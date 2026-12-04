import { isRecord, isTimestamp, readLiveSnapshot } from '../../lib/audit/public-snapshot';
import type { AuditErrorCode, AuditRequest, AuditResponse, ShareOutcome } from '../../lib/contracts';
import { fallbackFailureCopy, isKnownFailureCode } from './error-copy';
import { isSharePath } from './share-link';

/** Extends the wire codes with browser-only failures. */
export type UiFailureCode = AuditErrorCode | 'NETWORK_UNAVAILABLE' | 'CLIENT_TIMEOUT';

export type AuditFailure = {
  code: UiFailureCode;
  message: string;
  retryAfterSeconds?: number;
  requestId?: string;
};

export type AuditCallResult =
  | { ok: true; body: AuditResponse }
  | { ok: false; failure: AuditFailure };

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const MAX_RESPONSE_BYTES = 36 * 1024; // 32 KiB snapshot plus response envelope.
const REQUEST_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
// Allow the platform's 120-second function budget plus time for delivery.
export const CLIENT_AUDIT_DEADLINE_MS = 125_000;

async function readJson(response: Response): Promise<unknown> {
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json' || !response.body) {
    await response.body?.cancel().catch(() => {});
    return null;
  }

  const reader = response.body.getReader();
  const buffer = new Uint8Array(MAX_RESPONSE_BYTES);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > buffer.length) {
        await reader.cancel().catch(() => {});
        return null;
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length)));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function webOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.port === '' ? url.origin : null;
  } catch {
    return null;
  }
}

function isCanonicalWebOrigin(value: unknown): value is string {
  return typeof value === 'string' && webOrigin(value) === value;
}

function readShare(input: unknown, requested: boolean): ShareOutcome | null {
  if (!isRecord(input)) return null;
  if (!requested) return input.status === 'not_requested' ? { status: input.status } : null;
  if (input.status === 'created' && isSharePath(input.path) && isTimestamp(input.expiresAt)) {
    return { status: input.status, path: input.path, expiresAt: input.expiresAt };
  }
  if (input.status === 'unavailable' && (input.reason === 'rate_limited' || input.reason === 'store_unavailable')) {
    return { status: input.status, reason: input.reason };
  }
  return null;
}

function readAuditResponse(input: unknown, request: AuditRequest): AuditResponse | null {
  if (!isRecord(input) || (input.cache !== 'hit' && input.cache !== 'miss')
    || !isRecord(input.ai) || input.ai.status !== 'not_requested') return null;

  const audit = readLiveSnapshot(input.audit, isCanonicalWebOrigin);
  const share = readShare(input.share, request.share === true);
  if (!audit || !share || (input.cache === 'hit' && audit.status !== 'complete')) return null;
  const submitted = /^https?:/i.test(request.url) ? request.url : `https://${request.url}`;
  if (webOrigin(submitted) !== audit.target.submittedOrigin) return null;

  return { audit, cache: input.cache, share, ai: { status: 'not_requested' } };
}

function retryAfterSeconds(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const seconds = Number(value);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined;
}

function failure(code: UiFailureCode): AuditCallResult {
  return { ok: false, failure: { code, message: fallbackFailureCopy(code) } };
}

/** Send one same-origin POST. The browser supplies Origin and redirects are rejected. */
export async function requestAudit(
  input: { url: string; share: boolean },
  fetchImpl: FetchLike,
  signal?: AbortSignal,
): Promise<AuditCallResult> {
  const payload: AuditRequest = input.share ? { url: input.url, share: true } : { url: input.url };

  let response: Response;
  try {
    response = await fetchImpl('/api/audits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      signal,
    });
  } catch {
    return failure('NETWORK_UNAVAILABLE');
  }

  const parsed = await readJson(response);
  if (!response.ok) {
    const error = isRecord(parsed) && isRecord(parsed.error) ? parsed.error : null;
    if (!error || !isKnownFailureCode(error.code)
      || error.code === 'NETWORK_UNAVAILABLE' || error.code === 'CLIENT_TIMEOUT') {
      return failure('INTERNAL_ERROR');
    }
    const code = error.code;
    const canRetry = (response.status === 409 && code === 'AUDIT_IN_PROGRESS')
      || (response.status === 429 && code === 'RATE_LIMITED');
    const requestId = typeof error.requestId === 'string' && error.requestId.length === 36
      && REQUEST_ID.test(error.requestId) ? error.requestId : undefined;
    return {
      ok: false,
      failure: {
        code,
        message: fallbackFailureCopy(code),
        requestId,
        retryAfterSeconds: canRetry ? retryAfterSeconds(response.headers.get('retry-after')) : undefined,
      },
    };
  }

  const body = response.status === 200 ? readAuditResponse(parsed, payload) : null;
  return body ? { ok: true, body } : failure('INTERNAL_ERROR');
}

/** Bound both fetch and body reading, even if the transport is slow to acknowledge abort. */
export async function requestAuditWithDeadline(
  input: { url: string; share: boolean },
  fetchImpl: FetchLike,
  navigationSignal: AbortSignal,
): Promise<AuditCallResult> {
  if (navigationSignal.aborted) return failure('NETWORK_UNAVAILABLE');

  const deadline = new AbortController();
  const signal = AbortSignal.any([navigationSignal, deadline.signal]);
  let onAbort: () => void = () => {};
  const stopped = new Promise<AuditCallResult>((resolve) => {
    onAbort = () => resolve(failure(deadline.signal.aborted ? 'CLIENT_TIMEOUT' : 'NETWORK_UNAVAILABLE'));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  const timer = setTimeout(() => deadline.abort(), CLIENT_AUDIT_DEADLINE_MS);
  try {
    return await Promise.race([stopped, requestAudit(input, fetchImpl, signal)]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
  }
}
