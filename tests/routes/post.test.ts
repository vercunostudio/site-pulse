import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import type { AuditResponse } from '../../src/lib/contracts';
import { readPostAuditConfig } from '../../src/lib/server/config';
import { StoreError } from '../../src/lib/server/store';
import complete from '../psi/fixtures/complete.json';
import partial from '../psi/fixtures/partial.json';
import { completeSnapshot } from '../store/helpers';
import {
  API_KEY, ENV, HMAC_SECRET, ORIGIN, REDIS_TOKEN, TARGET,
  assertRedacted, auditRequest, expectAuditError, jsonUpstream, makeHarness,
} from './harness';

const originalKey = process.env.PSI_API_KEY;
before(() => { process.env.PSI_API_KEY = API_KEY; });
after(() => {
  if (originalKey === undefined) delete process.env.PSI_API_KEY;
  else process.env.PSI_API_KEY = originalKey;
});

async function success(response: Response): Promise<AuditResponse> {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  const text = await response.text();
  assertRedacted(text);
  assert.ok(!text.includes('synthetic=hidden'), 'response contains upstream query data');
  const body = JSON.parse(text) as AuditResponse;
  assert.deepEqual(Object.keys(body), ['audit', 'cache', 'share', 'ai']);
  return body;
}

test('live audits default off before touching a request body or any dependency', async () => {
  for (const AUDITS_ENABLED of [undefined, 'false', '']) {
    const h = makeHarness({ env: { AUDITS_ENABLED, APP_ORIGIN: undefined, PSI_API_KEY: undefined } });
    await expectAuditError(await h.post(auditRequest()), 503, 'AUDITS_DISABLED');
    assert.deepEqual(h.stages, []);
  }
});

test('invalid live configuration fails closed with sanitized, distinct correlation IDs', async () => {
  const errors = new Set<string>();
  for (const env of [
    { AUDITS_ENABLED: 'yes' }, { APP_ORIGIN: ORIGIN + '/path' }, { APP_ORIGIN: 'http://sitepulse.fixture.dev' },
    { PSI_API_KEY: undefined }, { AUDIT_HMAC_SECRET: ' ' },
    { UPSTASH_REDIS_REST_URL: 'http://redis.fixture.dev' },
    { UPSTASH_REDIS_REST_URL: 'https://redis.fixture.dev/?key=' + REDIS_TOKEN },
    { UPSTASH_REDIS_REST_TOKEN: undefined },
  ]) {
    const h = makeHarness({ env });
    errors.add(await expectAuditError(await h.post(auditRequest()), 503, 'DEPENDENCY_UNAVAILABLE'));
    assert.deepEqual(h.stages, []);
  }
  assert.equal(errors.size, 8);
  assert.notEqual(readPostAuditConfig(ENV)?.store.namespace,
    readPostAuditConfig({ ...ENV, VERCEL_ENV: 'production' })?.store.namespace);
});

test('requires exact configured Origin and JSON independently of host and forwarding headers', async () => {
  const h = makeHarness();
  for (const origin of [undefined, 'null', ORIGIN + '/', 'https://other.fixture.dev']) {
    const request = auditRequest(undefined, { origin, host: 'sitepulse.fixture.dev',
      'x-forwarded-host': 'sitepulse.fixture.dev' });
    await expectAuditError(await h.post(request), 403, 'INVALID_ORIGIN');
  }
  for (const mediaType of [undefined, 'text/plain', 'application/x-www-form-urlencoded']) {
    await expectAuditError(await h.post(auditRequest(undefined, { 'content-type': mediaType })),
      415, 'UNSUPPORTED_MEDIA_TYPE');
  }
  assert.deepEqual(h.stages, []);
});

test('rejects malformed JSON, invalid UTF-8, non-objects and unknown or mistyped fields', async () => {
  const h = makeHarness();
  for (const payload of [null, [], {}, { url: 4 }, { url: TARGET, share: 'true' },
    { url: TARGET, share: null }, { url: TARGET, includeAi: 1 }, { url: TARGET, unknown: API_KEY }]) {
    await expectAuditError(await h.post(auditRequest(payload)), 400, 'INVALID_REQUEST');
  }
  for (const raw of ['{', new Uint8Array([0xff]), '']) {
    await expectAuditError(await h.post(auditRequest(undefined, {}, raw)), 400, 'INVALID_REQUEST');
  }
  assert.deepEqual(h.stages, []);
});

test('limits actual streamed bytes and accepts a valid body at exactly 4096 bytes', async () => {
  const h = makeHarness();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(3000).fill(0x20));
      controller.enqueue(new Uint8Array(1097).fill(0x20));
    },
    cancel() { cancelled = true; },
  });
  const malformedLength = auditRequest(undefined, { 'content-length': '1' }, body);
  await expectAuditError(await h.post(malformedLength), 413, 'BODY_TOO_LARGE');
  assert.ok(cancelled);
  await expectAuditError(await h.post(auditRequest(undefined, {}, 'あ'.repeat(1366))),
    413, 'BODY_TOO_LARGE');
  assert.deepEqual(h.stages, []);

  const json = JSON.stringify({ url: TARGET });
  const exact = json.padEnd(4096);
  assert.equal((await h.post(auditRequest(undefined, { 'content-type': 'application/json; charset=utf-8' },
    exact))).status, 200);
});

test('rejects invalid and prohibited targets before Redis and never admits failed DNS checks', async () => {
  const h = makeHarness({ address: () => '10.0.0.1' });
  for (const url of [TARGET + '?token=' + API_KEY, 'https://a.dev/' + 'a'.repeat(2048), 'ftp://a.dev/']) {
    await expectAuditError(await h.post(auditRequest({ url })), 400, 'INVALID_REQUEST');
  }
  await expectAuditError(await h.post(auditRequest({ url: 'http://127.0.0.1/' })), 422, 'TARGET_NOT_PUBLIC');
  assert.deepEqual(h.stages, []);
  await expectAuditError(await h.post(auditRequest()), 422, 'TARGET_NOT_PUBLIC');
  assert.deepEqual(h.stages, ['ip', 'cache', 'dns']);

  const unreliableDns = makeHarness({ address: () => 'invalid DNS answer' });
  await expectAuditError(await unreliableDns.post(auditRequest()), 422, 'TARGET_UNVERIFIABLE');
  assert.deepEqual(unreliableDns.stages, ['ip', 'cache', 'dns']);
});

test('uses the production PSI and scoring pipeline in admissions and exposes only the public contract', async () => {
  const h = makeHarness();
  const result = await success(await h.post(auditRequest({ url: TARGET, includeAi: true })));
  assert.deepEqual(h.stages, ['ip', 'cache', 'dns', 'admit', 'psi', 'final-dns', 'commit']);
  assert.equal(result.cache, 'miss');
  assert.deepEqual(Object.keys(result.audit).sort(), [
    'categories', 'health', 'lab', 'lighthouseVersion', 'observedAt', 'recommendations',
    'schemaVersion', 'scoringVersion', 'security', 'source', 'status', 'strategy', 'target',
  ]);
  assert.deepEqual(result.audit.health, { status: 'complete', score: 86, coveragePercent: 100 });
  assert.deepEqual(result.audit.categories.performance, { status: 'available', value: 83 });
  assert.deepEqual(result.audit.lab.lcpMs, { status: 'available', value: 2114.25 });
  assert.deepEqual(result.audit.target, {
    submittedOrigin: 'https://fixture-site.dev', auditedOrigin: 'https://www.fixture-site.dev',
  });
  assert.deepEqual(result.audit.recommendations.map((r) => r.signalId),
    ['image-alt', 'meta-description', 'has-hsts', 'largest-contentful-paint']);
  assert.deepEqual(result.share, { status: 'not_requested' });
  assert.deepEqual(result.ai, { status: 'unavailable', reason: 'disabled' });
  for (const entry of h.fake.commands) assertRedacted(JSON.stringify(entry));

  const hit = await success(await h.post(auditRequest()));
  assert.equal(hit.cache, 'hit');
  assert.deepEqual(hit.audit, result.audit);
  assert.deepEqual(hit.ai, { status: 'not_requested' });
  assert.deepEqual(h.stages.slice(7), ['ip', 'cache']);
});

test('protects cached results with the per-IP limit and ignores spoofed forwarding headers', async () => {
  const h = makeHarness({ redis: async (stage, _command, run) => stage === 'cache'
    ? JSON.stringify(completeSnapshot()) : run() });
  for (let index = 0; index < 4; index++) {
    const spoofed = String(index + 1) + '.51.100.9';
    const response = await h.post(auditRequest(undefined, {
      'x-forwarded-for': spoofed, 'x-real-ip': spoofed, forwarded: 'for=' + spoofed,
    }));
    if (index < 3) assert.equal((await success(response)).cache, 'hit');
    else {
      await expectAuditError(response, 429, 'RATE_LIMITED');
      assert.equal(response.headers.get('Retry-After'), '600');
    }
  }
  assert.deepEqual(h.stages, ['ip', 'cache', 'ip', 'cache', 'ip', 'cache', 'ip']);

  const otherTrustedIp = await h.post(auditRequest(undefined, { 'x-vercel-forwarded-for': '203.0.113.12' }));
  assert.equal(otherTrustedIp.status, 200);
});

test('uses one bucket for missing or malformed platform IPs and never trusts that header outside Vercel', async () => {
  for (const env of [{ VERCEL: undefined }, { VERCEL_ENV: 'development' }, {}]) {
    const h = makeHarness({ env, redis: async (stage, _command, run) => stage === 'cache'
      ? JSON.stringify(completeSnapshot()) : run() });
    const values = Object.keys(env).length ? ['1.1.1.1', '2.2.2.2', '3.3.3.3', '4.4.4.4']
      : [undefined, '1.1.1.1, 2.2.2.2', 'invalid', '::1%lo0'];
    for (const [index, ip] of values.entries()) {
      const result = await h.post(auditRequest(undefined, { 'x-vercel-forwarded-for': ip, 'x-forwarded-for': '8.8.8.8' }));
      assert.equal(result.status, index < 3 ? 200 : 429);
    }
  }
});

test('groups IPv6 client addresses in the same /64 before applying the IP budget', async () => {
  const h = makeHarness({ redis: async (stage, _command, run) => stage === 'cache'
    ? JSON.stringify(completeSnapshot()) : run() });
  for (let index = 1; index <= 4; index++) {
    const result = await h.post(auditRequest(undefined, {
      'x-vercel-forwarded-for': '2001:4860:abcd:101::' + index,
    }));
    assert.equal(result.status, index < 4 ? 200 : 429);
  }
  assert.equal((await h.post(auditRequest(undefined, {
    'x-vercel-forwarded-for': '2001:4860:abcd:102::1',
  }))).status, 200);
});

test('serves an atomic cache recheck hit without invoking PSI or charging audit quotas', async () => {
  const h = makeHarness({ redis: async (stage, command, run, fake) => {
    if (stage === 'admit') fake.setRaw(String(command[3]), JSON.stringify(completeSnapshot()), null);
    return run();
  } });
  assert.equal((await success(await h.post(auditRequest()))).cache, 'hit');
  assert.deepEqual(h.stages, ['ip', 'cache', 'dns', 'admit']);
  assert.equal([...h.fake.state.keys()].some((key) => key.includes(':gmin:')), false);
});

test('only the admitted request invokes PSI when duplicate requests overlap', async () => {
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const h = makeHarness({ upstream: async () => {
    started.resolve();
    await resume.promise;
    return jsonUpstream(complete);
  } });
  const first = h.post(auditRequest());
  await started.promise;
  try {
    const duplicate = await h.post(auditRequest());
    await expectAuditError(duplicate, 409, 'AUDIT_IN_PROGRESS');
    assert.equal(duplicate.headers.get('retry-after'), '125');
    assert.equal(h.stages.filter((stage) => stage === 'psi').length, 1);
  } finally {
    resume.resolve();
  }
  await success(await first);
  assert.equal(h.stages.filter((stage) => stage === 'admit').length, 2);
  const counter = h.fake.commands.find((command) => command[2] === '5')?.[5];
  assert.equal(h.fake.counter(String(counter)), 1);
});

test('blocks PSI at each exhausted atomic budget and sets a positive UTC Retry-After', async () => {
  for (const [counterIndex, cap, seconds] of [[5, 5, 60], [6, 100, 43_200], [7, 10, 43_200]]) {
    const h = makeHarness({ redis: async (stage, command, run, fake) => {
      if (stage === 'admit') fake.setRaw(String(command[counterIndex]), String(cap), null);
      return run();
    } });
    const result = await h.post(auditRequest());
    await expectAuditError(result, 429, 'RATE_LIMITED');
    assert.equal(result.headers.get('retry-after'), String(seconds));
    assert.deepEqual(h.stages, ['ip', 'cache', 'dns', 'admit']);
  }
});

test('storage failures at the limiter, cache or admission fail closed without retry or PSI', async () => {
  for (const stage of ['ip', 'cache', 'admit']) {
    const h = makeHarness({ redis: async (current, _command, run) => {
      if (current === stage) throw new StoreError('timeout', REDIS_TOKEN);
      return run();
    } });
    await expectAuditError(await h.post(auditRequest()), 503, 'DEPENDENCY_UNAVAILABLE');
    assert.equal(h.stages.at(-1), stage);
    assert.equal(h.stages.filter((entry) => entry === stage).length, 1);
    assert.equal(h.stages.includes('psi'), false);
  }
});

test('ambiguous admission including a mismatched success token never invokes PSI, retries or refunds', async () => {
  for (const corrupt of [
    () => null,
    (token: string) => [0, (token.startsWith('A') ? 'B' : 'A') + token.slice(1)],
    () => [0, 'not-a-reservation'],
  ]) {
    const h = makeHarness({ redis: async (stage, command, run) => {
      const result = await run();
      return stage === 'admit' ? corrupt(String(command[8])) : result;
    } });
    await expectAuditError(await h.post(auditRequest()), 503, 'DEPENDENCY_UNAVAILABLE');
    assert.deepEqual(h.stages, ['ip', 'cache', 'dns', 'admit']);
    const [, , , , lease, minute, day, host] = h.fake.commands.at(-1) ?? [];
    assert.ok(h.fake.get(String(lease)));
    for (const counter of [minute, day, host]) assert.equal(h.fake.counter(String(counter)), 1);
  }
});

test('returns partial measurements and releases their lease without writing a cache entry', async () => {
  const h = makeHarness({ response: partial });
  const first = await success(await h.post(auditRequest()));
  assert.equal(first.audit.status, 'partial');
  assert.deepEqual(first.audit.health, { status: 'unavailable', reason: 'insufficient_coverage', coveragePercent: 35 });
  assert.deepEqual(first.audit.categories.performance, { status: 'available', value: 0 });
  assert.deepEqual(h.stages, ['ip', 'cache', 'dns', 'admit', 'psi', 'final-dns', 'release']);
  assert.equal([...h.fake.state.keys()].some((key) => key.includes(':cache:') || key.includes(':lease:')), false);
  assert.equal((await success(await h.post(auditRequest()))).cache, 'miss');
});

test('redacts upstream errors, preserves admitted charges, and releases failed audits', async () => {
  for (const [provider, status, code] of [
    ['unavailable', 503, 'PSI_UNAVAILABLE'], ['quota', 503, 'PSI_UNAVAILABLE'],
    ['invalid', 502, 'AUDIT_FAILED'], ['unsafe-final', 422, 'FINAL_TARGET_REJECTED'],
  ] as const) {
    const h = makeHarness({
      address: (hostname) => provider === 'unsafe-final' && hostname.startsWith('www.') ? '10.0.0.1' : '8.8.8.8',
      upstream: async () => {
        const secret = { message: API_KEY + TARGET + HMAC_SECRET };
        if (provider === 'unavailable') return jsonUpstream(secret, 503);
        if (provider === 'quota') return jsonUpstream(secret, 429);
        if (provider === 'invalid') return jsonUpstream(secret);
        return jsonUpstream(complete);
      },
    });
    await expectAuditError(await h.post(auditRequest({ url: TARGET, share: true })), status, code);
    assert.equal(h.stages.at(-1), 'release');
    assert.equal(h.stages.includes('commit'), false);
    assert.equal(h.stages.includes('share'), false);
    const admission = h.fake.commands.find((command) => command[2] === '5');
    assert.equal(h.fake.get(String(admission?.[4])), null);
    for (const index of [5, 6, 7]) assert.equal(h.fake.counter(String(admission?.[index])), 1);
  }
});

test('propagates PSI timeout and cancellation and safely cleans up the acquired lease', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const timeout of [true, false]) {
    const { promise: started, resolve } = Promise.withResolvers<void>();
    const caller = new AbortController();
    const h = makeHarness({
      upstream: async (_endpoint, { signal }) => new Promise((_resolve, reject) => {
        assert.ok(signal);
        signal.addEventListener('abort', () => reject(new Error(API_KEY)), { once: true });
        resolve();
      }),
    });
    const pending = h.post(auditRequest(undefined, {}, undefined, caller.signal));
    await started;
    if (timeout) t.mock.timers.tick(75_000);
    else caller.abort();
    await expectAuditError(await pending, 504, 'UPSTREAM_TIMEOUT');
    assert.equal(h.stages.at(-1), 'release');
  }
});

test('application deadline cancels a stalled request body before any dependency use', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { promise: reading, resolve } = Promise.withResolvers<void>();
  let cancelled = false;
  const requestBody = new ReadableStream<Uint8Array>({
    pull() { resolve(); },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  const h = makeHarness();
  const pending = h.post(auditRequest(undefined, {}, requestBody));
  await reading;
  t.mock.timers.tick(96_000);
  await expectAuditError(await pending, 504, 'UPSTREAM_TIMEOUT');
  assert.equal(cancelled, true);
  assert.deepEqual(h.stages, []);
});

test('a late audit leaves a replacement lease intact and performs no optional share write', async () => {
  const replacement = 'replacement-token';
  const h = makeHarness({ redis: async (stage, command, run, fake) => {
    if (stage === 'commit') fake.setRaw(String(command[3]), replacement, null);
    return run();
  } });
  const response = await success(await h.post(auditRequest({ url: TARGET, share: true })));
  assert.deepEqual(response.share, { status: 'unavailable', reason: 'store_unavailable' });
  assert.equal(h.stages.at(-1), 'commit');
  const commit = h.fake.commands.at(-1);
  assert.equal(h.fake.get(String(commit?.[3])), replacement);
  assert.equal(h.fake.get(String(commit?.[4])), null);
});

test('a storage failure after PSI keeps the valid audit and safely attempts lease cleanup once', async () => {
  const h = makeHarness({ redis: async (stage, _command, run) => {
    if (stage === 'commit') throw new StoreError('timeout', REDIS_TOKEN);
    return run();
  } });
  const result = await success(await h.post(auditRequest({ url: TARGET, share: true })));
  assert.deepEqual(result.share, { status: 'unavailable', reason: 'store_unavailable' });
  assert.deepEqual(h.stages.slice(-2), ['commit', 'release']);
});
