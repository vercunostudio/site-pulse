import 'server-only';

import https from 'node:https';
import type { IncomingHttpHeaders, RequestOptions } from 'node:http';
import { Writable, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

import { PsiError } from './errors';

const ENDPOINT = 'https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed';
const CATEGORIES = ['PERFORMANCE', 'ACCESSIBILITY', 'SEO', 'BEST_PRACTICES'];
const DEADLINE_MS = 75_000;
const MAX_BODY_BYTES = 5 * 1024 * 1024;

type PsiResponse = {
  statusCode?: number;
  headers: IncomingHttpHeaders;
  body: Readable;
};

export type PsiRequest = (
  endpoint: URL,
  options: Pick<RequestOptions, 'headers' | 'signal'>,
) => Promise<PsiResponse>;

const requestGoogle: PsiRequest = (endpoint, options) =>
  new Promise((resolve, reject) => {
    // https.get does not follow redirects or use the Next.js fetch cache and tracing.
    // Late-bound property access (not a static named import) so test doubles
    // and the offline network guard in tests/bootstrap.mjs are consulted at
    // call time. Production behavior is unchanged.
    https.get(endpoint, options, (response) => {
      resolve({ statusCode: response.statusCode, headers: response.headers, body: response });
    }).once('error', reject);
  });

async function readJson(response: PsiResponse, signal: AbortSignal): Promise<unknown> {
  const encoding = response.headers['content-encoding'];
  if (encoding !== undefined && encoding !== 'identity' && encoding !== 'gzip') {
    throw new PsiError('invalid_response');
  }

  const buffer = Buffer.allocUnsafe(MAX_BODY_BYTES);
  let length = 0;
  const collect = new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (length + chunk.length > MAX_BODY_BYTES) {
        done(new PsiError('response_too_large'));
        return;
      }
      chunk.copy(buffer, length);
      length += chunk.length;
      done();
    },
  });

  try {
    const streams = encoding === 'gzip'
      ? [response.body, createGunzip(), collect]
      : [response.body, collect];
    await pipeline(streams, { signal });
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length));
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof PsiError) throw error;
    throw new PsiError('invalid_response');
  }
}

function parseErrorReason(payload: unknown): 'quota_exceeded' | 'credentials_rejected' | undefined {
  if (!payload || typeof payload !== 'object' || !('error' in payload)) return;
  const error = payload.error;
  if (!error || typeof error !== 'object') return;

  if ('status' in error && error.status === 'RESOURCE_EXHAUSTED') return 'quota_exceeded';
  const details = 'details' in error && Array.isArray(error.details) ? error.details : [];
  const errors = 'errors' in error && Array.isArray(error.errors) ? error.errors : [];
  for (const entry of [...details, ...errors] as unknown[]) {
    if (!entry || typeof entry !== 'object' || !('reason' in entry)) continue;
    if (entry.reason === 'rateLimitExceeded' || entry.reason === 'dailyLimitExceeded'
      || entry.reason === 'userRateLimitExceeded' || entry.reason === 'RATE_LIMIT_EXCEEDED'
      || entry.reason === 'QUOTA_EXCEEDED') return 'quota_exceeded';
    if (entry.reason === 'API_KEY_INVALID' || entry.reason === 'keyInvalid') {
      return 'credentials_rejected';
    }
  }
}

async function readResponse(response: PsiResponse, signal: AbortSignal): Promise<unknown> {
  const { statusCode } = response;
  if (statusCode === 200) return readJson(response, signal);
  if (statusCode === 429) throw new PsiError('quota_exceeded');
  if (statusCode === 401) throw new PsiError('credentials_rejected');
  if (statusCode === undefined || statusCode === 408 || statusCode >= 500) {
    throw new PsiError('provider_unavailable');
  }

  if (statusCode === 400 || statusCode === 403) {
    let payload: unknown;
    try {
      payload = await readJson(response, signal);
    } catch (error) {
      if (!(error instanceof PsiError) || error.kind !== 'invalid_response') throw error;
    }
    const reason = parseErrorReason(payload);
    if (reason) throw new PsiError(reason);
    if (statusCode === 403) throw new PsiError('provider_unavailable');
  }

  throw new PsiError('unexpected_status');
}

export async function fetchPsiPayload(
  targetUrl: string,
  apiKey: string,
  callerSignal?: AbortSignal,
  request: PsiRequest = requestGoogle,
): Promise<unknown> {
  const endpoint = new URL(ENDPOINT);
  endpoint.searchParams.set('url', targetUrl);
  endpoint.searchParams.set('strategy', 'MOBILE');
  endpoint.searchParams.set('locale', 'en');
  for (const category of CATEGORIES) endpoint.searchParams.append('category', category);

  const deadline = new AbortController();
  const signal = callerSignal ? AbortSignal.any([callerSignal, deadline.signal]) : deadline.signal;
  const timer = setTimeout(() => deadline.abort(), DEADLINE_MS);
  let response: PsiResponse | undefined;
  try {
    signal.throwIfAborted();
    response = await request(endpoint, {
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip',
        'X-Goog-Api-Key': apiKey,
      },
      signal,
    });
    signal.throwIfAborted();
    const payload = await readResponse(response, signal);
    signal.throwIfAborted();
    return payload;
  } catch (error) {
    if (callerSignal?.aborted) throw new PsiError('cancelled');
    if (deadline.signal.aborted) throw new PsiError('timeout');
    if (error instanceof PsiError) throw error;
    throw new PsiError('provider_unavailable');
  } finally {
    clearTimeout(timer);
    response?.body.destroy();
  }
}
