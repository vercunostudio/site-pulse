import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evalResult, StoreError } from '../../src/lib/server/store';
import { completeSnapshot, makeStore, partialSnapshot, urlVariant } from './helpers';

test('concurrent duplicate requests admit exactly once and conflict afterwards', async () => {
  const { store, fake } = makeStore();
  const url = urlVariant(0);
  const results = await Promise.all(
    Array.from({ length: 6 }, () => store.admitAudit({ canonicalUrl: url })),
  );
  const admitted = results.filter((entry) => entry.outcome === 'admitted');
  const conflicts = results.filter((entry) => entry.outcome === 'lease_conflict');
  assert.equal(admitted.length, 1);
  assert.equal(conflicts.length, 5);
  // Only the admitted request was charged against the minute budget (KEYS[3]).
  const admissionCommand = fake.commands.find(([name, script]) => name === 'EVAL'
    && typeof script === 'string' && script.includes("redis.call('INCR', KEYS[3])"));
  assert.ok(admissionCommand);
  const minuteCounterKey = String(admissionCommand![5]);
  assert.equal(fake.counter(minuteCounterKey), 1);
});

test('a mismatched reservation token fails closed while concurrent duplicates still conflict', async () => {
  const { fake } = makeStore();
  const { store } = makeStore({ executor: async (command) => {
    const result = await fake.executor(command);
    if (!Array.isArray(result) || result[0] !== 0) return result;
    const submitted = String(command[8]);
    assert.deepEqual(result, [0, submitted]);
    const mismatched = (submitted.startsWith('A') ? 'B' : 'A') + submitted.slice(1);
    return [0, mismatched];
  } });

  const url = urlVariant(0);
  const [first, second] = await Promise.allSettled([
    store.admitAudit({ canonicalUrl: url }), store.admitAudit({ canonicalUrl: url }),
  ]);
  assert.equal(first.status, 'rejected');
  if (first.status === 'rejected') {
    assert.ok(first.reason instanceof StoreError);
    assert.equal(first.reason.kind, 'ambiguous');
  }
  assert.deepEqual(second, { status: 'fulfilled', value: { outcome: 'lease_conflict' } });
  assert.equal(fake.commands.length, 2);
  const [, , , , lease, minute, day, host, token] = fake.commands[0];
  assert.equal(fake.get(String(lease)), token);
  for (const key of [minute, day, host]) assert.equal(fake.counter(String(key)), 1);
});

test('global minute budget: five admitted, sixth limited, window reset restores access', async () => {
  const { store, fake, advance } = makeStore();
  for (let index = 0; index < 5; index += 1) {
    const decision = await store.admitAudit({ canonicalUrl: urlVariant(index) });
    assert.equal(decision.outcome, 'admitted');
  }
  const sixth = await store.admitAudit({ canonicalUrl: urlVariant(5) });
  assert.deepEqual(sixth, { outcome: 'rate_limited', budget: 'minute' });
  advance(61_000);
  const afterWindow = await store.admitAudit({ canonicalUrl: urlVariant(6) });
  assert.equal(afterWindow.outcome, 'admitted');
  assert.ok(fake.commands.length >= 7);
});

test('global daily budget: 100 admitted, 101st limited, new UTC day restores access', async () => {
  const { store, advance } = makeStore();
  // Space admissions across minute windows and hostnames so only the day
  // budget is exercised (minute cap 5/min, host cap 10/host/day).
  for (let index = 0; index < 100; index += 1) {
    if (index > 0 && index % 5 === 0) advance(61_000);
    const decision = await store.admitAudit({ canonicalUrl: `https://host-${index}.fixture.dev/` });
    assert.equal(decision.outcome, 'admitted', String(index));
  }
  advance(61_000); // cross the minute window: only the day budget can reject now
  const extra = await store.admitAudit({ canonicalUrl: urlVariant(100) });
  assert.deepEqual(extra, { outcome: 'rate_limited', budget: 'day' });
  advance(86_500_000);
  const nextDay = await store.admitAudit({ canonicalUrl: urlVariant(101) });
  assert.equal(nextDay.outcome, 'admitted');
});

test('hostname-day cap: ten audits per host, eleventh limited, other hosts unaffected', async () => {
  const { store, advance } = makeStore();
  // Advance across minute windows so the minute cap never fires first.
  for (let index = 0; index < 10; index += 1) {
    if (index > 0) advance(61_000);
    const decision = await store.admitAudit({ canonicalUrl: `https://fixture-site.dev/page-${index}` });
    assert.equal(decision.outcome, 'admitted', String(index));
  }
  const blocked = await store.admitAudit({ canonicalUrl: 'https://fixture-site.dev/page-10' });
  assert.deepEqual(blocked, { outcome: 'rate_limited', budget: 'host' });
  const otherHost = await store.admitAudit({ canonicalUrl: 'https://other-fixture.dev/' });
  assert.equal(otherHost.outcome, 'admitted');
});

test('hostname quota uses a new UTC key at midnight while the old key still has TTL', async () => {
  const { store, fake, nowMs, advance } = makeStore();
  advance(Date.UTC(2026, 11, 1, 23, 58) - nowMs);
  for (let index = 0; index < 10; index += 1) {
    if (index === 5) advance(60_000);
    assert.equal((await store.admitAudit({ canonicalUrl: urlVariant(index) })).outcome, 'admitted');
  }
  const oldHostKey = String(fake.commands[0][7]);
  assert.match(oldHostKey, /^test:host:2026-12-01:[A-Za-z0-9_-]{43}$/);
  advance(60_000);
  const firstNewDay = await store.admitAudit({ canonicalUrl: urlVariant(10) });
  assert.equal(firstNewDay.outcome, 'admitted');
  const newHostKey = String(fake.commands.at(-1)?.[7]);
  assert.match(newHostKey, /^test:host:2026-12-02:[A-Za-z0-9_-]{43}$/);
  assert.equal(fake.counter(oldHostKey), 10);
  assert.equal(fake.counter(newHostKey), 1);

  advance(6_000);
  assert.equal(fake.get(oldHostKey), null);
  assert.equal(fake.counter(newHostKey), 1);
  for (let index = 11; index < 20; index += 1) {
    if (index === 15) advance(60_000);
    assert.equal((await store.admitAudit({ canonicalUrl: urlVariant(index) })).outcome, 'admitted');
  }
  advance(60_000);
  assert.deepEqual(await store.admitAudit({ canonicalUrl: urlVariant(20) }), {
    outcome: 'rate_limited', budget: 'host',
  });
});

test('rejected admissions never consume budget', async () => {
  const { store, fake } = makeStore();
  for (let index = 0; index < 5; index += 1) {
    await store.admitAudit({ canonicalUrl: urlVariant(index) });
  }
  await store.admitAudit({ canonicalUrl: urlVariant(5) }); // rejected on minute budget
  const admissionCommand = fake.commands.find(([name, script]) => name === 'EVAL'
    && typeof script === 'string' && script.includes("redis.call('INCR', KEYS[3])"));
  const minuteCounterKey = String(admissionCommand![5]);
  assert.equal(fake.counter(minuteCounterKey), 5);
});

test('a completed audit short-circuits later admissions as a cache hit', async () => {
  const { store } = makeStore();
  const url = urlVariant(0);
  const first = await store.admitAudit({ canonicalUrl: url });
  assert.equal(first.outcome, 'admitted');
  const done = await store.completeAudit({ canonicalUrl: url, leaseToken: (first as { leaseToken: string }).leaseToken, snapshot: completeSnapshot() });
  assert.deepEqual(done, { outcome: 'committed' });

  const second = await store.admitAudit({ canonicalUrl: url });
  assert.equal(second.outcome, 'cache_hit');
  assert.deepEqual((second as { snapshot: object }).snapshot, completeSnapshot());
});

test('expired leases free the URL: a new admission succeeds and the old token goes stale', async () => {
  const { store, advance } = makeStore();
  const url = urlVariant(0);
  const first = await store.admitAudit({ canonicalUrl: url });
  const token = (first as { leaseToken: string }).leaseToken;
  advance(126_000); // lease TTL is 125 s
  const second = await store.admitAudit({ canonicalUrl: url });
  assert.equal(second.outcome, 'admitted');
  const stale = await store.completeAudit({
    canonicalUrl: url, leaseToken: token, snapshot: completeSnapshot(),
  });
  assert.deepEqual(stale, { outcome: 'stale_lease' });
  // The stale token wrote nothing: the new lease is still the only holder.
  const third = await store.admitAudit({ canonicalUrl: url });
  assert.equal(third.outcome, 'lease_conflict');
});

test('committed snapshots serve from cache for 15 minutes, then expire', async () => {
  const { store, advance } = makeStore();
  const url = urlVariant(0);
  const decision = await store.admitAudit({ canonicalUrl: url });
  await store.completeAudit({
    canonicalUrl: url, leaseToken: (decision as { leaseToken: string }).leaseToken, snapshot: completeSnapshot(),
  });
  assert.deepEqual(await store.getSnapshot(url), completeSnapshot());
  advance(900_000 + 1);
  assert.equal(await store.getSnapshot(url), null);
});

test('committing with the wrong token writes nothing', async () => {
  const { store } = makeStore();
  const url = urlVariant(0);
  await store.admitAudit({ canonicalUrl: url });
  const outcome = await store.completeAudit({
    canonicalUrl: url, leaseToken: 'wrong-token', snapshot: completeSnapshot(),
  });
  assert.deepEqual(outcome, { outcome: 'stale_lease' });
  assert.equal(await store.getSnapshot(url), null);
  const conflict = await store.admitAudit({ canonicalUrl: url });
  assert.equal(conflict.outcome, 'lease_conflict');
});

test('partial results are never cached; the lease is released instead', async () => {
  const { store } = makeStore();
  const url = urlVariant(0);
  const decision = await store.admitAudit({ canonicalUrl: url });
  const outcome = await store.completeAudit({
    canonicalUrl: url, leaseToken: (decision as { leaseToken: string }).leaseToken, snapshot: partialSnapshot(),
  });
  assert.deepEqual(outcome, { outcome: 'released' });
  assert.equal(await store.getSnapshot(url), null);
  const next = await store.admitAudit({ canonicalUrl: url });
  assert.equal(next.outcome, 'admitted');
});

test('releasing a lease never refunds charged counters', async () => {
  const { store, fake } = makeStore();
  const url = urlVariant(0);
  const decision = await store.admitAudit({ canonicalUrl: url });
  const token = (decision as { leaseToken: string }).leaseToken;
  const admissionCommand = fake.commands.find(([name, script]) => name === 'EVAL'
    && typeof script === 'string' && script.includes("redis.call('INCR', KEYS[3])"));
  const minuteCounterKey = String(admissionCommand![5]);
  assert.equal(fake.counter(minuteCounterKey), 1);
  assert.equal(await store.releaseLease({ canonicalUrl: url, leaseToken: token }), 'released');
  assert.equal(fake.counter(minuteCounterKey), 1);
});

test('corrupt cached payloads fail closed instead of serving or silently missing', async () => {
  const { store, fake } = makeStore();
  const url = urlVariant(0);
  const decision = await store.admitAudit({ canonicalUrl: url });
  const token = (decision as { leaseToken: string }).leaseToken;
  await store.completeAudit({ canonicalUrl: url, leaseToken: token, snapshot: completeSnapshot() });
  // Corrupt the stored snapshot in place.
  const cacheKey = String(fake.commands.find(([name, script]) => name === 'EVAL'
    && typeof script === 'string' && script.includes("'EX', tonumber(ARGV[3])"))![4]);
  fake.setRaw(cacheKey, '{"schemaVersion":2,"garbage":true}', Number.MAX_SAFE_INTEGER);
  assert.equal(await store.getSnapshot(url), null);
  await assert.rejects(store.admitAudit({ canonicalUrl: url }), (error: unknown) => {
    assert.ok(error instanceof StoreError);
    assert.equal(error.kind, 'invalid_snapshot');
    return true;
  });
});

test('non-array script results are ambiguous and fail closed', async () => {
  const { store } = makeStore({ executor: async () => 'unexpected-scalar' });
  await assert.rejects(store.admitAudit({ canonicalUrl: urlVariant(0) }), (error: unknown) => {
    assert.ok(error instanceof StoreError);
    assert.equal(error.kind, 'ambiguous');
    return true;
  });
});

test('evalResult guards reply shape', () => {
  assert.deepEqual(evalResult([0, 'token']), [0, 'token']);
  assert.throws(() => evalResult('nope'), (error: unknown) => error instanceof StoreError && error.kind === 'ambiguous');
});
