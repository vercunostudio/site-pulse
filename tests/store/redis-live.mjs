/**
 * REAL-REDIS EVAL VERIFICATION — explicitly NOT part of `npm test`.
 *
 * Runs the actual Lua scripts from src/lib/server/store/scripts.ts against a
 * disposable local Redis (docker redis:7-alpine, loopback only). This proves
 * real EVAL atomicity, TTL and stale-token semantics; the offline fake in
 * fake-redis.ts only mirrors them. Upstash REST transport itself is verified
 * later at WP09 with an authorized test database.
 *
 * Supply REDIS_LIVE_URL for a password-protected disposable loopback Redis 7
 * and REDIS_LIVE_DISPOSABLE_RUN_ID from INFO server on that instance.
 * Run: node --import tsx --import ./tests/store/redis-live-loader.mjs tests/store/redis-live.mjs
 */
import assert from 'node:assert/strict';
import net from 'node:net';
import { createRedisHarnessScope, readDisposableRedisTarget, verifyDisposableRedis } from './redis-live-safety.ts';

const target = readDisposableRedisTarget(process.env);

const { ADMISSION_SCRIPT, COMMIT_SCRIPT, RELEASE_SCRIPT, SHARE_SCRIPT, IP_LIMIT_SCRIPT } =
  await import('../../src/lib/server/store/scripts.ts');
const { createAuditStore, StoreError } = await import('../../src/lib/server/store/index.ts');

// --- Minimal binary-safe RESP client (no new dependencies) -------------------
function createRespClient({ host, port }) {
  const socket = net.connect({ host, port });
  socket.setNoDelay(true);
  const queue = [];
  let buffer = Buffer.alloc(0);
  let disconnected;
  function failPending(error) {
    disconnected = error;
    for (const entry of queue.splice(0)) entry.reject(error);
  }
  socket.setTimeout(5_000, () => socket.destroy(new Error('Local Redis connection timed out.')));
  socket.on('error', failPending);
  socket.on('close', () => failPending(new Error('Local Redis connection closed.')));

  // Cursor-based RESP reply parser: returns [value, bytesConsumed] or null
  // when more bytes are needed.
  function readReplyAt(start) {
    if (start >= buffer.length) return null;
    const type = String.fromCharCode(buffer[start]);
    const lineEnd = buffer.indexOf('\r\n', start);
    if (lineEnd === -1) return null;
    const head = buffer.subarray(start + 1, lineEnd).toString();
    if (type === '+') return [head, lineEnd + 2];
    if (type === ':') return [Number(head), lineEnd + 2];
    if (type === '-') return [new Error(head), lineEnd + 2];
    if (type === '$') {
      const length = Number(head);
      if (length === -1) return [null, lineEnd + 2];
      const total = lineEnd + 2 + length + 2;
      if (buffer.length < total) return null;
      return [buffer.subarray(lineEnd + 2, lineEnd + 2 + length).toString(), total];
    }
    if (type === '*') {
      const count = Number(head);
      if (count === -1) return [null, lineEnd + 2];
      let cursor = lineEnd + 2;
      const parts = [];
      for (let index = 0; index < count; index += 1) {
        const parsed = readReplyAt(cursor);
        if (parsed === null) return null;
        const [value, consumed] = parsed;
        parts.push(value);
        cursor = consumed;
      }
      return [parts, cursor];
    }
    throw new Error(`Unknown RESP type ${type}`);
  }

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (queue.length === 0) return;
      let parsed;
      try {
        parsed = readReplyAt(0);
      } catch (error) {
        buffer = Buffer.alloc(0);
        queue.shift().reject(error);
        continue;
      }
      if (parsed === null) return;
      const [value, consumed] = parsed;
      buffer = buffer.subarray(consumed);
      const entry = queue.shift();
      if (value instanceof Error) entry.reject(value);
      else entry.resolve(value);
    }
  });

  function encode(args) {
    let out = `*${args.length}\r\n`;
    for (const arg of args) {
      const bytes = Buffer.isBuffer(arg) ? arg : Buffer.from(String(arg), 'utf8');
      out += `$${bytes.length}\r\n`;
      out += bytes.toString('binary') + '\r\n';
    }
    return Buffer.from(out, 'binary');
  }

  return {
    connect: () => new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('error', reject);
    }),
    async run(...args) {
      if (disconnected) throw disconnected;
      return new Promise((resolve, reject) => {
        queue.push({ resolve, reject });
        socket.write(encode(args));
      });
    },
    close: () => socket.destroy(),
  };
}

const redis = createRespClient(target);
const run = (command) => redis.run(...command);
const scope = createRedisHarnessScope(run);
const cmd = (...args) => scope.execute(args);

// --- Scenarios (real EVAL against real redis-server) -------------------------
const NK = scope.key;
// Redis GET returns bulk strings; counters need Number() for assertions.
const getInt = async (key) => {
  const value = await cmd('GET', key);
  return value === null ? null : Number(value);
};
const ADMIT = (cacheKey, leaseKey, minuteKey, dayKey, hostKey, token, maxMinute = 5, maxDay = 100, maxHost = 10) =>
  cmd('EVAL', ADMISSION_SCRIPT, '5', cacheKey, leaseKey, minuteKey, dayKey, hostKey,
    token, 120, 86400, 86400, maxMinute, maxDay, maxHost);

const scenarios = [];
const check = (name, fn) => scenarios.push({ name, fn });

check('ADMISSION_SCRIPT atomicity under true concurrency', async () => {
  const keys = [NK('cache', 'c'), NK('lease', 'c'), NK('gmin', 'c'), NK('gday', 'c'), NK('host', 'c')];
  await cmd('DEL', ...keys);
  const races = await Promise.all(Array.from({ length: 20 }, (_, index) => ADMIT(...keys, `tok-${index}`)));
  const admitted = races.filter((result) => result[0] === 0);
  const conflicts = races.filter((result) => result[0] === 2);
  assert.equal(admitted.length, 1, `exactly one admission, got ${admitted.length}`);
  assert.equal(conflicts.length, 19);
  assert.deepEqual(admitted[0], [0, `tok-${races.indexOf(admitted[0])}`]);
  assert.equal(await cmd('GET', NK('lease', 'c')), admitted[0][1]);
  assert.equal(await getInt(NK('gmin', 'c')), 1);
  assert.equal(await getInt(NK('gday', 'c')), 1);
  assert.equal(await getInt(NK('host', 'c')), 1);
});

check('store rejects a mismatched reply and uses a fresh hostname budget at UTC midnight', async () => {
  let now = Date.UTC(2026, 11, 1, 23, 59);
  let corruptReply = true;
  let oldHostKey;
  const store = createAuditStore({
    namespace: scope.namespace,
    restUrl: 'https://store-test.invalid',
    restToken: 'offline-store-token',
    hmacSecret: 'disposable-integration-store-secret',
    now: () => now,
    executor: async (command) => {
      const result = await cmd(...command);
      if (corruptReply && command[1] === ADMISSION_SCRIPT) {
        corruptReply = false;
        oldHostKey = command[7];
        assert.deepEqual(result, [0, command[8]]);
        await cmd('SET', oldHostKey, 10, 'EX', 65);
        return [0, 'mismatched'];
      }
      return result;
    },
  });

  const canonicalUrl = 'https://fixture-site.dev/before';
  await assert.rejects(store.admitAudit({ canonicalUrl }), (error) =>
    error instanceof StoreError && error.kind === 'ambiguous');
  assert.deepEqual(await store.admitAudit({ canonicalUrl }), { outcome: 'lease_conflict' });
  now += 60_000;
  assert.equal((await store.admitAudit({ canonicalUrl: 'https://fixture-site.dev/after' })).outcome, 'admitted');
  assert.equal(await getInt(oldHostKey), 10);
});

check('minute/day/host budgets reject at the exact configured caps', async () => {
  const keys = (id) => [NK('cache', id), NK('lease', id), NK('gmin', 'cap'), NK('gday', 'cap'), NK('host', 'caph')];
  await cmd('DEL', ...keys('m0'), NK('gmin', 'cap'), NK('gday', 'cap'), NK('host', 'caph'));
  for (let index = 0; index < 5; index += 1) {
    const result = await ADMIT(...keys(`m${index}`), 'tok');
    assert.equal(result[0], 0, `admission ${index}`);
  }
  assert.deepEqual(await ADMIT(...keys('m-over'), 'tok'), [3, 'minute']);
  // Fresh minute window: only the day budget can reject now.
  await cmd('DEL', NK('gmin', 'cap'));
  await cmd('SET', NK('gday', 'cap'), '100', 'EX', 86400);
  assert.deepEqual(await ADMIT(...keys('d-over'), 'tok'), [3, 'day']);
  await cmd('DEL', NK('gmin', 'cap'));
  await cmd('SET', NK('gday', 'cap'), '50', 'EX', 86400);
  await cmd('SET', NK('host', 'caph'), '10', 'EX', 86400);
  assert.deepEqual(await ADMIT(...keys('h-over'), 'tok'), [3, 'host']);
});

check('cache repopulation short-circuits admission into a hit without charging', async () => {
  const keys = [NK('cache-hit', 'x'), NK('lease-hit', 'x'), NK('gmin-hit', 'x'), NK('gday-hit', 'x'), NK('host-hit', 'x')];
  await cmd('DEL', ...keys);
  await cmd('SET', NK('cache-hit', 'x'), '{"schemaVersion":1}', 'EX', 900);
  const result = await ADMIT(...keys, 'tok');
  assert.equal(result[0], 1);
  assert.equal(result[1], '{"schemaVersion":1}');
  assert.equal(await getInt(NK('gmin-hit', 'x')), null);
  assert.equal(await cmd('GET', NK('lease-hit', 'x')), null);
});

check('COMMIT_SCRIPT token compare: correct commits, wrong token writes nothing', async () => {
  await cmd('DEL', NK('lease-c', '1'), NK('cache-c', '1'));
  await cmd('SET', NK('lease-c', '1'), 'good', 'EX', 125);
  assert.equal(await cmd('EVAL', COMMIT_SCRIPT, '2', NK('lease-c', '1'), NK('cache-c', '1'), 'good', 'payload', 900), 1);
  assert.equal(await cmd('GET', NK('cache-c', '1')), 'payload');
  assert.equal(await cmd('GET', NK('lease-c', '1')), null);
  assert.equal(await cmd('EVAL', COMMIT_SCRIPT, '2', NK('lease-c', '1'), NK('cache-c', '1'), 'stale', 'x', 900), 0);
  assert.equal(await cmd('GET', NK('cache-c', '1')), 'payload');
});

check('lease TTL expiry frees the URL and the old token goes stale', async () => {
  await cmd('DEL', NK('lease-t', '1'), NK('cache-t', '1'));
  await cmd('SET', NK('lease-t', '1'), 'old', 'PX', 300);
  await new Promise((resolve) => setTimeout(resolve, 700));
  assert.equal(await cmd('GET', NK('lease-t', '1')), null);
  assert.equal(await cmd('EVAL', RELEASE_SCRIPT, '1', NK('lease-t', '1'), 'old'), 0);
  // After expiry a fresh admission succeeds (no lingering lease conflict).
  const keys = [NK('cache-t', '1'), NK('lease-t', '1'), NK('gmin-t', '1'), NK('gday-t', '1'), NK('host-t', '1')];
  await cmd('DEL', ...keys);
  assert.equal((await ADMIT(...keys, 'new')).length, 2);
});

check('RELEASE_SCRIPT never refunds charged counters', async () => {
  await cmd('SET', NK('lease-r', '1'), 'tok', 'EX', 125);
  await cmd('SET', NK('gmin-r', '1'), '3', 'EX', 120);
  assert.equal(await cmd('EVAL', RELEASE_SCRIPT, '1', NK('lease-r', '1'), 'tok'), 1);
  assert.equal(await getInt(NK('gmin-r', '1')), 3);
});

check('counter TTLs actually expire (real TTL semantics)', async () => {
  await cmd('DEL', NK('gmin-ttl', '1'));
  await cmd('INCR', NK('gmin-ttl', '1'));
  await cmd('EXPIRE', NK('gmin-ttl', '1'), 1);
  assert.equal(await cmd('TTL', NK('gmin-ttl', '1')), 1);
  await new Promise((resolve) => setTimeout(resolve, 1400));
  assert.equal(await cmd('GET', NK('gmin-ttl', '1')), null);
});

check('SHARE_SCRIPT: cap, NX immutability, seven-day TTL', async () => {
  await cmd('DEL', NK('sday-s', '1'), NK('share-s', '1'), NK('sday-s', '2'), NK('share-s', '2'));
  const share = (dayKey, shareKey, payload) =>
    cmd('EVAL', SHARE_SCRIPT, '2', dayKey, shareKey, 86400, 2, 604800, payload);
  assert.equal(await share(NK('sday-s', '1'), NK('share-s', 'a'), 'snap-1'), 1);
  assert.equal(await share(NK('sday-s', '1'), NK('share-s', 'b'), 'snap-2'), 1);
  assert.equal(await share(NK('sday-s', '1'), NK('share-s', 'c'), 'snap-3'), 0); // day cap = 2
  assert.equal(await cmd('GET', NK('share-s', 'a')), 'snap-1');
  await cmd('SET', NK('share-s', '2'), 'original', 'EX', 604800);
  assert.equal(await share(NK('sday-s', '2'), NK('share-s', '2'), 'other'), -1); // NX collision
  assert.equal(await cmd('GET', NK('share-s', '2')), 'original');
  const ttl = await cmd('TTL', NK('share-s', 'a'));
  assert.ok(ttl > 604700 && ttl <= 604800, `share TTL ~7 days, got ${ttl}`);
});

check('IP_LIMIT_SCRIPT fixed window: 3 allowed, 4th rejected, rejections counted', async () => {
  await cmd('DEL', NK('ip', 'w1'));
  for (let index = 0; index < 3; index += 1) {
    assert.equal(await cmd('EVAL', IP_LIMIT_SCRIPT, '1', NK('ip', 'w1'), 3, 600), 1);
  }
  assert.equal(await cmd('EVAL', IP_LIMIT_SCRIPT, '1', NK('ip', 'w1'), 3, 600), 0);
  assert.equal(await getInt(NK('ip', 'w1')), 4);
  const ttl = await cmd('TTL', NK('ip', 'w1'));
  assert.ok(ttl > 0 && ttl <= 600, `window TTL set once, got ${ttl}`);
});

check('a runtime error inside a script does not roll back earlier writes', async () => {
  // Corrupt the day counter so its INCR fails mid-script: the minute INCR and
  // its TTL already happened and must persist (Redis scripts are atomic in
  // isolation but NOT transactional on runtime errors). No lease is written,
  // the caller sees a failure and never calls the provider — fail closed.
  const keys = [NK('cache-err', 'e'), NK('lease-err', 'e'), NK('gmin-err', 'e'), NK('gday-err', 'e'), NK('host-err', 'e')];
  await cmd('DEL', ...keys);
  await cmd('SET', NK('gday-err', 'e'), 'not-a-number', 'EX', 86400);
  await assert.rejects(ADMIT(...keys, 'tok'), /value is not an integer/);
  assert.equal(await getInt(NK('gmin-err', 'e')), 1);
  assert.ok((await cmd('TTL', NK('gmin-err', 'e'))) > 0, 'minute counter carries its TTL');
  assert.equal(await cmd('GET', NK('lease-err', 'e')), null);
  assert.equal(await cmd('GET', NK('host-err', 'e')), null);
});

// --- Run all scenarios -------------------------------------------------------
let pass = 0;
const failures = [];
const sentinel = createRedisHarnessScope(run);
const sentinelKey = sentinel.key('sentinel');
const sentinelValue = sentinel.namespace;
try {
  await redis.connect();
  await verifyDisposableRedis(run, target);
  assert.equal(await sentinel.execute(['SET', sentinelKey, sentinelValue, 'NX', 'EX', 600]), 'OK');
  try {
    for (const { name, fn } of scenarios) {
      try {
        await fn();
        pass += 1;
        console.log(`ok - ${name}`);
      } catch (error) {
        failures.push(name);
        console.log(`NOT OK - ${name}: ${error.message}`);
      }
    }
  } finally {
    await scope.cleanup();
    assert.equal(await sentinel.execute(['GET', sentinelKey]), sentinelValue);
    console.log('ok - unrelated sentinel survived test run and cleanup');
  }
} finally {
  try {
    await sentinel.cleanup();
  } finally {
    redis.close();
  }
}
console.log(`\nredis-live: ${pass} passed, ${failures.length} failed (real redis-server EVAL)`);
process.exitCode = failures.length === 0 ? 0 : 1;
