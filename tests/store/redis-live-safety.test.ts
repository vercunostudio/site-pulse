import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createRedisHarnessScope, readDisposableRedisTarget, verifyDisposableRedis } from './redis-live-safety';
import type { RedisCommand } from '../../src/lib/server/store/client';

const RUN_ID = 'a'.repeat(40);
const PASSWORD = 'fixture-passphrase-that-is-local';
const targetEnv = (authority = '127.0.0.1:16379', database = '0') => ({
  REDIS_LIVE_URL: `redis://:${PASSWORD}@${authority}/${database}`,
  REDIS_LIVE_DISPOSABLE_RUN_ID: RUN_ID,
});

test('Redis live harness accepts only an authorized literal loopback target', () => {
  assert.equal(readDisposableRedisTarget(targetEnv()).host, '127.0.0.1');
  assert.equal(readDisposableRedisTarget(targetEnv('[::1]:16379')).host, '::1');
  for (const env of [
    {}, targetEnv('redis.example:16379'), targetEnv('localhost:16379'), targetEnv('127.1:16379'),
    targetEnv('[::ffff:127.0.0.1]:16379'), targetEnv('127.0.0.1:6379'), targetEnv('127.0.0.1'),
    targetEnv('127.0.0.1:16379', '1'), targetEnv('127.0.0.1:16379', '0?mode=prod'),
    { ...targetEnv(), NODE_ENV: 'production' }, { ...targetEnv(), VERCEL_ENV: 'production' },
    { ...targetEnv(), REDIS_LIVE_DISPOSABLE_RUN_ID: 'wrong' },
  ]) {
    assert.throws(() => readDisposableRedisTarget(env), /disposable|dedicated/);
  }
});

test('Redis instance attestation rejects an ambiguous server without issuing writes', async () => {
  const target = readDisposableRedisTarget(targetEnv());
  for (const info of [
    `redis_version:7.4.12\r\nredis_mode:standalone\r\nrun_id:${'b'.repeat(40)}\r\n`,
    `redis_version:7.4.12\r\nredis_mode:cluster\r\nrun_id:${RUN_ID}\r\n`,
    `redis_version:8.0.0\r\nredis_mode:standalone\r\nrun_id:${RUN_ID}\r\n`,
  ]) {
    const operations: unknown[] = [];
    await assert.rejects(verifyDisposableRedis(async (command) => {
      operations.push(command[0]);
      return command[0] === 'AUTH' ? 'OK' : info;
    }, target), /does not match/);
    assert.deepEqual(operations, ['AUTH', 'INFO']);
  }
  await verifyDisposableRedis(async (command) =>
    command[0] === 'AUTH' ? 'OK' : `redis_version:7.4.12\r\nredis_mode:standalone\r\nrun_id:${RUN_ID}\r\n`, target);
});

test('Redis harness cleanup deletes only fresh keys claimed by the current scope', async () => {
  const data = new Map([['unrelated:sentinel', 'preserve']]);
  const run = async ([verb, key, value, ...rest]: RedisCommand) => {
    assert.ok(typeof key === 'string');
    if (verb === 'EXISTS') return Number(data.has(key));
    if (verb === 'SET') return data.set(key, String(value));
    if (verb === 'DEL') return [key, value, ...rest].filter((item) => typeof item === 'string' && data.delete(item)).length;
    throw new Error('Unexpected command');
  };
  const first = createRedisHarnessScope(run);
  const other = createRedisHarnessScope(run);
  const collision = first.key('existing');
  const firstKey = first.key('one');
  const otherKey = other.key('two');
  data.set(collision, 'also preserve');
  await assert.rejects(first.execute(['SET', collision, 'new']), /already exists/);
  await assert.rejects(first.execute(['DEL', 'unrelated:sentinel']), /outside this run/);
  await assert.rejects(first.execute(['FLUSHDB']), /allowlist/);
  await first.execute(['SET', firstKey, 'temporary']);
  await other.execute(['SET', otherKey, 'still needed']);
  await first.cleanup();
  assert.deepEqual(Object.fromEntries(data), {
    'unrelated:sentinel': 'preserve',
    [collision]: 'also preserve',
    [otherKey]: 'still needed',
  });
});
