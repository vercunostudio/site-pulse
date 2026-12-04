import 'server-only';

import { StoreError } from './errors';

/** One Redis command (or EVAL with its script source) as a JSON array. */
export type RedisCommand = readonly unknown[];

/** Executes a single Redis command; Upstash regional primaries serialize EVAL. */
export type RedisExecutor = (command: RedisCommand) => Promise<unknown>;

/** Per-operation deadline for Redis calls (docs/ARCHITECTURE.md: 2 seconds). */
export const REDIS_DEADLINE_MS = 2_000;
export const MAX_SNAPSHOT_BYTES = 32 * 1024;
// One snapshot can be represented as an escaped JSON string in a REST reply.
export const MAX_REDIS_RESPONSE_BYTES = 6 * MAX_SNAPSHOT_BYTES + 1_024;

export type RestExecutorOptions = {
  restUrl: string;
  restToken: string;
  deadlineMs?: number;
  /** Injectable for tests; production uses global fetch. */
  fetchImpl?: typeof fetch;
};

async function readRestPayload(body: ReadableStream<Uint8Array> | null): Promise<Record<string, unknown>> {
  if (!body) throw new StoreError('unavailable', 'Upstash REST returned an empty body.');
  const reader = body.getReader();
  const buffer = new Uint8Array(MAX_REDIS_RESPONSE_BYTES);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > buffer.length) {
        void reader.cancel().catch(() => {});
        throw new StoreError('unavailable', 'Upstash REST response exceeded the size limit.');
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length)));
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      throw new StoreError('unavailable', 'Upstash REST returned an unexpected body.');
    }
    return data as Record<string, unknown>;
  } finally {
    reader.releaseLock();
  }
}

/**
 * Minimal Upstash REST executor: POST the whole command as a JSON array body,
 * Bearer-authenticated, and return the `result` field. Any transport failure,
 * non-2xx status, provider error, malformed body or deadline overrun becomes a
 * typed StoreError so every caller can fail closed. Provider error text is
 * never embedded in our error messages.
 */
export function createRestExecutor(options: RestExecutorOptions): RedisExecutor {
  const { restUrl, restToken, deadlineMs = REDIS_DEADLINE_MS, fetchImpl = fetch } = options;
  let base: URL;
  try {
    base = new URL(restUrl);
  } catch {
    throw new StoreError('invalid_configuration', 'Upstash REST URL is not a valid URL.');
  }
  if (base.protocol !== 'https:' || base.pathname.replace(/\/+$/, '') !== '') {
    throw new StoreError('invalid_configuration', 'Upstash REST URL must be an HTTPS origin.');
  }

  return async (command) => {
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), deadlineMs);
    try {
      const response = await fetchImpl(base, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${restToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(command),
        signal: deadline.signal,
        redirect: 'error',
        cache: 'no-store',
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new StoreError('unavailable', `Upstash REST returned HTTP ${response.status}.`);
      }
      const payload = await readRestPayload(response.body);
      if (payload.error !== undefined && payload.error !== null) {
        throw new StoreError('unavailable', 'Upstash REST reported a command error.');
      }
      if (!('result' in payload)) {
        throw new StoreError('unavailable', 'Upstash REST returned an unexpected body.');
      }
      return payload.result;
    } catch (error) {
      if (error instanceof StoreError) throw error;
      if (deadline.signal.aborted) throw new StoreError('timeout', 'Upstash REST exceeded the per-operation deadline.');
      throw new StoreError('unavailable', 'Upstash REST request failed.');
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * Asserts an EVAL reply is the expected array shape; anything else is treated
 * as an ambiguous reservation and fails closed.
 */
export function evalResult(result: unknown): unknown[] {
  if (!Array.isArray(result)) throw new StoreError('ambiguous', 'Redis returned an unexpected script result shape.');
  return result;
}
