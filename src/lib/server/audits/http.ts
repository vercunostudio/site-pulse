import 'server-only';

import { randomUUID } from 'node:crypto';
import { addAbortListener } from 'node:events';

import type { AuditErrorCode, AuditErrorResponse, AuditRequest } from '../../contracts';

const MAX_BODY_BYTES = 4 * 1024;
const REQUEST_FIELDS = new Set(['url', 'share', 'includeAi']);

const PUBLIC_ERRORS = {
  INVALID_REQUEST: [400, 'Enter a valid public page URL and try again.'],
  INVALID_ORIGIN: [403, 'This request must come from SitePulse.'],
  BODY_TOO_LARGE: [413, 'The audit request exceeds 4 KiB.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Send the audit request as JSON.'],
  TARGET_NOT_PUBLIC: [422, 'Enter a public website URL.'],
  TARGET_UNVERIFIABLE: [422, 'SitePulse could not verify that this website is public.'],
  FINAL_TARGET_REJECTED: [422, 'The audited destination could not be verified as public.'],
  AUDIT_IN_PROGRESS: [409, 'An audit for this page is already running.'],
  RATE_LIMITED: [429, 'The audit limit has been reached. Try again later.'],
  AUDITS_DISABLED: [503, 'Live audits are currently disabled.'],
  DEPENDENCY_UNAVAILABLE: [503, 'The audit service is temporarily unavailable. Try again later.'],
  PSI_UNAVAILABLE: [503, 'PageSpeed Insights is temporarily unavailable. Try again later.'],
  AUDIT_FAILED: [502, 'PageSpeed Insights could not produce a usable audit.'],
  UPSTREAM_TIMEOUT: [504, 'The audit took too long. Try again later.'],
  INTERNAL_ERROR: [500, 'Something went wrong while processing the audit.'],
} as const satisfies Record<AuditErrorCode, readonly [number, string]>;

export class AuditHttpError extends Error {
  constructor(readonly code: AuditErrorCode) {
    super(code);
  }
}

export function auditJson(body: unknown, status = 200, retryAfter?: number): Response {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  if (retryAfter !== undefined) headers.set('Retry-After', String(retryAfter));
  return Response.json(body, { status, headers });
}

export function auditError(code: AuditErrorCode, retryAfter?: number): Response {
  const [status, message] = PUBLIC_ERRORS[code];
  const body: AuditErrorResponse = { error: { code, message, requestId: randomUUID() } };
  return auditJson(body, status, retryAfter);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readJsonBody(request: Request, signal: AbortSignal): Promise<unknown> {
  if (!request.body) throw new AuditHttpError('INVALID_REQUEST');
  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  const abort = addAbortListener(signal, cancel);
  const buffer = new Uint8Array(MAX_BODY_BYTES);
  let length = 0;
  try {
    signal.throwIfAborted();
    while (true) {
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) break;
      if (length + chunk.value.byteLength > MAX_BODY_BYTES) {
        cancel();
        throw new AuditHttpError('BODY_TOO_LARGE');
      }
      buffer.set(chunk.value, length);
      length += chunk.value.byteLength;
    }
    const json = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length));
    return JSON.parse(json) as unknown;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof AuditHttpError) throw error;
    throw new AuditHttpError('INVALID_REQUEST');
  } finally {
    abort[Symbol.dispose]();
    reader.releaseLock();
  }
}

export async function readAuditRequest(
  request: Request,
  origin: string,
  signal: AbortSignal,
): Promise<Required<AuditRequest>> {
  if (request.headers.get('origin') !== origin) throw new AuditHttpError('INVALID_ORIGIN');

  const mediaType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') throw new AuditHttpError('UNSUPPORTED_MEDIA_TYPE');

  const body = await readJsonBody(request, signal);
  if (!isRecord(body) || Object.keys(body).some((key) => !REQUEST_FIELDS.has(key))
    || typeof body.url !== 'string'
    || (body.share !== undefined && typeof body.share !== 'boolean')
    || (body.includeAi !== undefined && typeof body.includeAi !== 'boolean')) {
    throw new AuditHttpError('INVALID_REQUEST');
  }
  return { url: body.url, share: body.share ?? false, includeAi: body.includeAi ?? false };
}
