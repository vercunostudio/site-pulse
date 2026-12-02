import {
  ADMISSION_SCRIPT,
  COMMIT_SCRIPT,
  IP_LIMIT_SCRIPT,
  RELEASE_SCRIPT,
  SHARE_SCRIPT,
} from '../../src/lib/server/store/scripts';

/**
 * OFFLINE FAKE ONLY — this is a JavaScript mirror of the Lua scripts in
 * src/lib/server/store/scripts.ts executed over an in-memory map. It proves
 * the store's orchestration, boundaries and fail-closed behavior, but it does
 * NOT prove real Redis EVAL atomicity or TTL semantics; those require a live
 * Upstash (or local Redis) environment and stay on the WP08/WP09 checklist.
 *
 * The dispatch matches the exact production script source: any edit to
 * scripts.ts that is not mirrored here makes the fake throw and every store
 * test fail, so the two cannot silently drift apart.
 */
export type FakeRedisOptions = { now?: () => number };

type Entry = { value: string; expiresAt: number | null };

export function createFakeRedis(options: FakeRedisOptions = {}) {
  const now = options.now ?? (() => 0);
  const state = new Map<string, Entry>();
  const commands: unknown[][] = [];

  const alive = (entry: Entry | undefined): entry is Entry =>
    entry !== undefined && (entry.expiresAt === null || entry.expiresAt > now());

  const get = (key: string): string | null => {
    const entry = state.get(key);
    if (!alive(entry)) {
      state.delete(key);
      return null;
    }
    return entry.value;
  };

  const setRaw = (key: string, value: string, expiresAt: number | null) => {
    state.set(key, { value, expiresAt });
  };

  const del = (key: string) => {
    state.delete(key);
  };

  // Redis INCR keeps an existing TTL; it only creates when absent.
  const incr = (key: string): number => {
    const current = get(key);
    if (current === null) {
      setRaw(key, '1', null);
      return 1;
    }
    const next = Number.parseInt(current, 10);
    if (!Number.isInteger(next)) throw new Error('FakeRedis: INCR on non-integer value');
    const value = String(next + 1);
    const entry = state.get(key)!;
    state.set(key, { value, expiresAt: entry.expiresAt });
    return next + 1;
  };

  const expire = (key: string, seconds: number) => {
    const entry = state.get(key);
    if (entry) state.set(key, { ...entry, expiresAt: now() + seconds * 1000 });
  };

  const counter = (key: string): number => {
    const value = get(key);
    return value === null ? 0 : Number.parseInt(value, 10);
  };

  // Mirrors ADMISSION_SCRIPT line by line.
  const admission = (keys: string[], argv: unknown[]): unknown[] => {
    const [cacheKey, leaseKey, minuteKey, dayKey, hostKey] = keys;
    const [token, minuteTtl, dayTtl, hostTtl, maxMinute, maxDay, maxHost] = argv;
    const cached = get(cacheKey);
    if (cached !== null) return [1, cached];
    if (get(leaseKey) !== null) return [2];
    if (counter(minuteKey) >= Number(maxMinute)) return [3, 'minute'];
    if (counter(dayKey) >= Number(maxDay)) return [3, 'day'];
    if (counter(hostKey) >= Number(maxHost)) return [3, 'host'];
    const minute = incr(minuteKey);
    if (minute === 1) expire(minuteKey, Number(minuteTtl));
    const day = incr(dayKey);
    if (day === 1) expire(dayKey, Number(dayTtl));
    const host = incr(hostKey);
    if (host === 1) expire(hostKey, Number(hostTtl));
    setRaw(leaseKey, String(token), now() + 125 * 1000); // SET ... EX 125
    return [0, token];
  };

  // Mirrors COMMIT_SCRIPT.
  const commit = (keys: string[], argv: unknown[]): number => {
    const [leaseKey, cacheKey] = keys;
    const [token, payload, cacheTtl] = argv;
    if (get(leaseKey) !== token) return 0;
    setRaw(cacheKey, String(payload), now() + Number(cacheTtl) * 1000);
    del(leaseKey);
    return 1;
  };

  // Mirrors RELEASE_SCRIPT.
  const release = (keys: string[], argv: unknown[]): number => {
    const [leaseKey] = keys;
    const [token] = argv;
    if (get(leaseKey) !== token) return 0;
    del(leaseKey);
    return 1;
  };

  // Mirrors SHARE_SCRIPT.
  const share = (keys: string[], argv: unknown[]): number => {
    const [dayKey, shareKey] = keys;
    const [dayTtl, maxPerDay, shareTtl, payload] = argv;
    if (counter(dayKey) >= Number(maxPerDay)) return 0;
    const charged = incr(dayKey);
    if (charged === 1) expire(dayKey, Number(dayTtl));
    if (get(shareKey) !== null) return -1; // SET ... NX failed
    setRaw(shareKey, String(payload), now() + Number(shareTtl) * 1000);
    return 1;
  };

  // Mirrors IP_LIMIT_SCRIPT.
  const ipLimit = (keys: string[], argv: unknown[]): number => {
    const [windowKey] = keys;
    const [limit, ttl] = argv;
    const count = incr(windowKey);
    if (count === 1) expire(windowKey, Number(ttl));
    if (count > Number(limit)) return 0;
    return 1;
  };

  const executor = async (command: readonly unknown[]) => {
    commands.push([...command]);
    const [name, ...rest] = [...command] as [string, ...unknown[]];
    if (name === 'GET') return get(String(rest[0]));
    if (name === 'EVAL') {
      const [script, numkeys, ...keyArgs] = rest as [string, string, ...unknown[]];
      const keys = keyArgs.slice(0, Number(numkeys)).map(String);
      const argv = keyArgs.slice(Number(numkeys));
      if (script === ADMISSION_SCRIPT) return admission(keys, argv);
      if (script === COMMIT_SCRIPT) return commit(keys, argv);
      if (script === RELEASE_SCRIPT) return release(keys, argv);
      if (script === SHARE_SCRIPT) return share(keys, argv);
      if (script === IP_LIMIT_SCRIPT) return ipLimit(keys, argv);
      throw new Error('FakeRedis: unimplemented script — mirror out of sync with scripts.ts');
    }
    throw new Error(`FakeRedis: unsupported command ${name}`);
  };

  return {
    executor,
    state,
    commands,
    get,
    setRaw,
    del,
    /** Direct primitive access for boundary inspection (e.g. counter values). */
    counter,
  };
}
