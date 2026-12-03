import 'server-only';

/**
 * Atomic Redis primitives (EVAL) for the audit store.
 *
 * Every script below is a single atomic unit: Upstash regional databases run
 * each EVAL against one primary with no interleaving, so check-then-write
 * sequences inside a script cannot race. Never replace a script with a
 * non-atomic pipeline of REST commands.
 *
 * Charging policy (docs/ARCHITECTURE.md, docs/SECURITY_REQUIREMENTS.md):
 * counters are only incremented for admitted work, reserved requests are
 * never refunded (including on timeout), and cache commits plus lease
 * releases only happen when the stored lease token still matches.
 */

/**
 * Atomic audit admission after a DNS-validated cache miss.
 *
 * KEYS: 1 cache snapshot, 2 lease, 3 global-minute counter, 4 global-day
 *       counter, 5 hostname-day counter.
 * ARGV: 1 lease token, 2 minute-counter TTL (s), 3 day-counter TTL (s),
 *       4 host-counter TTL (s), 5 max/min, 6 max/day, 7 max/hostname/day.
 *
 * Returns:
 *   {1, snapshot}   cache was repopulated meanwhile -> serve the hit
 *   {2}             a lease already exists -> AUDIT_IN_PROGRESS
 *   {3, reason}     a budget is exhausted (minute | day | host) -> RATE_LIMITED
 *   {0, token}      admitted; counters charged and lease held
 */
export const ADMISSION_SCRIPT = `
local cached = redis.call('GET', KEYS[1])
if cached then
  return {1, cached}
end
local lease = redis.call('GET', KEYS[2])
if lease then
  return {2}
end
if (tonumber(redis.call('GET', KEYS[3])) or 0) >= tonumber(ARGV[5]) then
  return {3, 'minute'}
end
if (tonumber(redis.call('GET', KEYS[4])) or 0) >= tonumber(ARGV[6]) then
  return {3, 'day'}
end
if (tonumber(redis.call('GET', KEYS[5])) or 0) >= tonumber(ARGV[7]) then
  return {3, 'host'}
end
local minute = redis.call('INCR', KEYS[3])
if minute == 1 then
  redis.call('EXPIRE', KEYS[3], tonumber(ARGV[2]))
end
local day = redis.call('INCR', KEYS[4])
if day == 1 then
  redis.call('EXPIRE', KEYS[4], tonumber(ARGV[3]))
end
local host = redis.call('INCR', KEYS[5])
if host == 1 then
  redis.call('EXPIRE', KEYS[5], tonumber(ARGV[4]))
end
redis.call('SET', KEYS[2], ARGV[1], 'EX', 125) -- 125 s = LEASE_TTL_SECONDS
return {0, ARGV[1]}
`;

/**
 * Commit a finished audit: write the cache snapshot only if the lease token
 * still matches, then release the lease. No refund in any path.
 *
 * KEYS: 1 lease, 2 cache. ARGV: 1 token, 2 snapshot payload, 3 cache TTL (s).
 * Returns 1 when committed, 0 when the lease went stale.
 */
export const COMMIT_SCRIPT = `
local lease = redis.call('GET', KEYS[1])
if lease ~= ARGV[1] then
  return 0
end
redis.call('SET', KEYS[2], ARGV[2], 'EX', tonumber(ARGV[3]))
redis.call('DEL', KEYS[1])
return 1
`;

/**
 * Release the lease without writing anything (failed or partial audit).
 * Token-compared; never refunds charged counters.
 *
 * KEYS: 1 lease. ARGV: 1 token. Returns 1 when released, 0 when stale.
 */
export const RELEASE_SCRIPT = `
local lease = redis.call('GET', KEYS[1])
if lease ~= ARGV[1] then
  return 0
end
redis.call('DEL', KEYS[1])
return 1
`;

/**
 * Create a share: check and charge the daily share cap, then store the
 * immutable snapshot under a fresh random ID with NX (no overwrite) and a
 * seven-day TTL — atomically.
 *
 * KEYS: 1 share-day counter, 2 share key.
 * ARGV: 1 day-counter TTL (s), 2 max/day, 3 share TTL (s), 4 snapshot payload.
 * Returns 1 created, 0 rate limited, -1 ID collision (ambiguous).
 */
export const SHARE_SCRIPT = `
local count = tonumber(redis.call('GET', KEYS[1])) or 0
if count >= tonumber(ARGV[2]) then
  return 0
end
local charged = redis.call('INCR', KEYS[1])
if charged == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local stored = redis.call('SET', KEYS[2], ARGV[4], 'EX', tonumber(ARGV[3]), 'NX')
if not stored then
  return -1
end
return 1
`;

/**
 * Fixed-window per-requester limiter covering every valid POST, including
 * cache hits. Rejected attempts stay counted inside the same window; the
 * window key expires on its own.
 *
 * KEYS: 1 window counter. ARGV: 1 limit, 2 window TTL (s).
 * Returns 1 allowed, 0 rate limited.
 */
export const IP_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
end
if count > tonumber(ARGV[1]) then
  return 0
end
return 1
`;
