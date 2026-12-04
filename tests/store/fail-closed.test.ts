import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createAuditStore, StoreError } from '../../src/lib/server/store';
import { completeSnapshot, makeStore, urlVariant } from './helpers';

test('rejects oversized stored data before parsing, including multibyte text', async () => {
  const payload = JSON.stringify({ ...completeSnapshot(), ignored: 'é'.repeat(20_000) });
  const { store } = makeStore({ executor: async () => payload });
  assert.equal(await store.getShare('AAAAAAAAAAAAAAAAAAAAAA'), null);
  assert.equal(await store.getSnapshot(urlVariant(0)), null);
});

test('a failing Redis executor fails closed on every operation', async () => {
  const { store } = makeStore({ executor: async () => { throw new Error('synthetic redis outage'); } });
  for (const attempt of [
    () => store.limitPerIp('identity-hash'),
    () => store.admitAudit({ canonicalUrl: urlVariant(0) }),
    () => store.getSnapshot(urlVariant(0)),
    () => store.createShare(completeSnapshot()),
  ]) {
    await assert.rejects(attempt, (error: unknown) => {
      assert.ok(error instanceof StoreError);
      assert.equal(error.kind, 'unavailable');
      assert.doesNotMatch(error.message, /synthetic/);
      return true;
    });
  }
});

test('getSnapshot throws on storage failure instead of reporting a cache miss', async () => {
  // A miss would authorize a provider call; a failure must not.
  const { store } = makeStore({ executor: async () => { throw new Error('synthetic'); } });
  await assert.rejects(store.getSnapshot(urlVariant(0)), (error: unknown) => {
    assert.ok(error instanceof StoreError);
    assert.equal(error.kind, 'unavailable');
    return true;
  });
});

test('timeouts surface as a distinct typed kind', async () => {
  const { store } = makeStore({ executor: async () => { throw new StoreError('timeout'); } });
  await assert.rejects(store.admitAudit({ canonicalUrl: urlVariant(0) }),
    (error: unknown) => error instanceof StoreError && error.kind === 'timeout');
});

test('invalid configuration fails before any Redis call', () => {
  const base = {
    namespace: 'test',
    restUrl: 'https://store-test.invalid',
    restToken: 'offline-store-token',
    hmacSecret: 'offline-store-test-hmac-secret',
  };
  const cases: Array<Record<string, string>> = [
    { ...base, namespace: '' },
    { ...base, restUrl: '' },
    { ...base, restToken: '' },
    { ...base, hmacSecret: '' },
    { ...base, namespace: 'bad namespace with spaces' },
    { ...base, namespace: 'x'.repeat(65) },
  ];
  for (const config of cases) {
    assert.throws(() => createAuditStore(config as unknown as Parameters<typeof createAuditStore>[0]),
      (error: unknown) => error instanceof StoreError && error.kind === 'invalid_configuration');
  }
});

test('oversized snapshots release the lease and fail without a provider call path', async () => {
  const { store } = makeStore();
  const url = urlVariant(0);
  const decision = await store.admitAudit({ canonicalUrl: url });
  assert.equal(decision.outcome, 'admitted');
  const bloated = { ...completeSnapshot(), lighthouseVersion: '13.2.0-' + 'x'.repeat(40_000) };
  await assert.rejects(store.completeAudit({
    canonicalUrl: url, leaseToken: (decision as { leaseToken: string }).leaseToken, snapshot: bloated,
  }), (error: unknown) => error instanceof StoreError && error.kind === 'invalid_snapshot');
  // The lease was released as part of the failure path.
  const next = await store.admitAudit({ canonicalUrl: url });
  assert.equal(next.outcome, 'admitted');
});
