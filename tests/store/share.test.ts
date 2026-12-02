import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SHARE_TTL_SECONDS, StoreError } from '../../src/lib/server/store';
import { SHARE_SCRIPT } from '../../src/lib/server/store/scripts';
import { completeSnapshot, makeStore, urlVariant } from './helpers';

test('created shares use the documented ID format and seven-day expiry', async () => {
  const { store, nowMs } = makeStore();
  const snapshot = completeSnapshot();
  const created = await store.createShare(snapshot);
  assert.equal(created.outcome, 'created');
  if (created.outcome !== 'created') return;
  assert.match(created.id, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(created.expiresAt, new Date(nowMs + SHARE_TTL_SECONDS * 1000).toISOString());
  assert.deepEqual(await store.getShare(created.id), snapshot);
});

test('share reads fail closed for malformed IDs without touching Redis', async () => {
  const { store, fake } = makeStore();
  const before = fake.commands.length;
  for (const invalid of ['short', 'a'.repeat(22) + '=', 'a+b/cdEFghijklmnopqrst']) {
    await assert.rejects(store.getShare(invalid), (error: unknown) => {
      assert.ok(error instanceof StoreError);
      assert.equal(error.kind, 'invalid_share_id');
      return true;
    });
  }
  assert.equal(fake.commands.length, before);
});

test('unknown but well-formed share IDs return null (generic 404 path)', async () => {
  const { store } = makeStore();
  assert.equal(await store.getShare('AAAAAAAAAAAAAAAAAAAAAA'), null);
});

test('the daily share cap allows 100 and rejects the 101st, resetting next UTC day', async () => {
  const { store, advance } = makeStore();
  for (let index = 0; index < 100; index += 1) {
    const created = await store.createShare(completeSnapshot());
    assert.equal(created.outcome, 'created');
  }
  const overCap = await store.createShare(completeSnapshot());
  assert.deepEqual(overCap, { outcome: 'rate_limited' });
  advance(86_500_000);
  const nextDay = await store.createShare(completeSnapshot());
  assert.equal(nextDay.outcome, 'created');
});

test('stored shares expire after seven days', async () => {
  const { store, advance } = makeStore();
  const created = await store.createShare(completeSnapshot());
  if (created.outcome !== 'created') throw new Error('expected created');
  assert.notEqual(await store.getShare(created.id), null);
  advance(7 * 86_400_000 + 1_000);
  assert.equal(await store.getShare(created.id), null);
});

test('share snapshots are immutable: NX refuses to overwrite an existing ID', async () => {
  // Mirror-level check: the store generates fresh random IDs per call, so the
  // NX collision path is exercised directly against the fake's script mirror.
  const { fake, nowMs } = makeStore();
  fake.setRaw('existing:share', 'payload', nowMs + 1000);
  const result = await fake.executor([
    'EVAL', SHARE_SCRIPT, '2', 'existing:sday', 'existing:share', 100, 100, 604_800, 'other-payload',
  ]);
  assert.equal(result, -1);
});
