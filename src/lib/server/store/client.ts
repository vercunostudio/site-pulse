import 'server-only';

import { StoreError } from './errors';

/** One Redis command (or EVAL with its script source) as a JSON array. */
export type RedisCommand = readonly unknown[];

/** Executes a single Redis command; Upstash regional primaries serialize EVAL. */
export type RedisExecutor = (command: RedisCommand) => Promise<unknown>;

/** Per-operation deadline for Redis calls (docs/ARCHITECTURE.md: 2 seconds). */
export const REDIS_DEADLINE_MS = 2_000;

export type RestExecutorOptions = {
  restUrl: string;
  restToken: string;
  deadlineMs?: number;
  /** Injectable for tests; production uses global fetch. */
  fetchImpl?: typeof fetch;
};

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
      if (!response.ok) throw new StoreError('unavailable', `Upstash REST returned HTTP ${response.status}.`);
      const payload = (await response.json()) as { result?: unknown; error?: unknown };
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
