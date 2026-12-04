import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import type { AuditResponse } from '../../src/lib/contracts';
import { isValidShareId, SHARE_TTL_SECONDS, StoreError } from '../../src/lib/server/store';
import { completeSnapshot, partialSnapshot } from '../store/helpers';
import { buildAuditSnapshot, selectRecommendations } from '../../src/lib/audit';
import {
  API_KEY, REDIS_TOKEN, TARGET, assertRedacted, auditRequest, expectAuditError, makeHarness,
} from './harness';

const originalKey = process.env.PSI_API_KEY;
before(() => { process.env.PSI_API_KEY = API_KEY; });
after(() => {
  if (originalKey === undefined) delete process.env.PSI_API_KEY;
  else process.env.PSI_API_KEY = originalKey;
});

const VALID_ID = Buffer.alloc(16, 1).toString('base64url');

function expectPrivateHtml(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.match(response.headers.get('content-type') ?? '', /^text\/html; charset=utf-8$/);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const csp = response.headers.get('content-security-policy') ?? '';
  for (const directive of ["default-src 'none'", "base-uri 'self'", "object-src 'none'",
    "frame-ancestors 'none'", "form-action 'self'", "connect-src 'self'",
    "style-src 'self'", "font-src 'self'"]) {
    assert.ok(csp.split('; ').includes(directive), directive);
  }
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|script-src|\*/);
}

test('creates an unlisted snapshot only after opt-in, including from cache, and serves generic 404 after seven days', async () => {
  const h = makeHarness({ env: { CONSULTATION_URL: 'https://vercuno.fixture.dev/consult?source=share&via=sitepulse' } });
  const initial = await h.post(auditRequest({ url: TARGET, share: false }));
  assert.equal(initial.status, 200);
  const initialBody = await initial.json() as AuditResponse;
  assert.deepEqual(initialBody.share, { status: 'not_requested' });
  assert.equal(h.stages.includes('share'), false);

  const creation = await h.post(auditRequest({ url: TARGET, share: true }));
  assert.equal(creation.status, 200);
  const { audit, share, cache } = await creation.json() as AuditResponse;
  assert.equal(cache, 'hit');
  assert.equal(share.status, 'created');
  if (share.status !== 'created') assert.fail('expected an opt-in share');
  assert.deepEqual(audit, initialBody.audit);
  assert.equal(share.expiresAt, new Date(h.now() + SHARE_TTL_SECONDS * 1_000).toISOString());
  assert.deepEqual(h.stages.slice(-3), ['ip', 'cache', 'share']);

  const id = share.path.slice(3);
  assert.ok(isValidShareId(id));
  h.advance(SHARE_TTL_SECONDS * 1_000 - 1);
  const report = await h.get(id);
  expectPrivateHtml(report, 200);
  const html = await report.text();
  assertRedacted(html);
  assert.match(html, /<title>Shared SitePulse audit \| SitePulse<\/title>/);
  assert.match(html, /Page paths are omitted from shared reports/);
  assert.match(html, /passive Lighthouse checks cover HTTPS, mixed content, and strong HSTS/);
  assert.match(html, /source=share&amp;via=sitepulse/);
  assert.ok(!html.includes(id));
  assert.ok(!html.includes('synthetic=hidden'));

  h.advance(1);
  const expired = await h.get(id);
  const missing = await h.get(VALID_ID);
  expectPrivateHtml(expired, 404);
  expectPrivateHtml(missing, 404);
  assert.equal(await expired.text(), await missing.text());
});

test('rejects malformed and non-canonical base64url share IDs before store configuration or lookup', async () => {
  const h = makeHarness({ env: { UPSTASH_REDIS_REST_TOKEN: undefined } });
  for (const id of ['short', 'AAAAAAAAAAAAAAAAAAAAAB', 'a'.repeat(23), 'A'.repeat(21) + '=']) {
    const result = await h.get(id);
    expectPrivateHtml(result, 404);
    assert.ok(!(await result.text()).includes(id));
  }
  assert.deepEqual(h.stages, []);
  const goodId = await h.get(VALID_ID);
  expectPrivateHtml(goodId, 503);
});

test('keeps reports readable with live audit creation disabled and ignores an invalid CTA URL', async () => {
  const h = makeHarness({
    env: {
      AUDITS_ENABLED: 'false', PSI_API_KEY: undefined, APP_ORIGIN: undefined,
      CONSULTATION_URL: 'javascript:void(0)',
    },
    redis: async (stage, _command, run) => stage === 'get-share' ? JSON.stringify(completeSnapshot()) : run(),
  });
  const response = await h.get(VALID_ID);
  expectPrivateHtml(response, 200);
  const html = await response.text();
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /<button\b[^>]* disabled="">Book a VERCUNO consultation<\/button>/);
  assert.match(html, /Consultation booking is currently unavailable/);
  assert.deepEqual(h.stages, ['get-share']);
});

test('returns a distinct and sanitized retry page on Redis failure', async () => {
  const h = makeHarness({
    redis: async () => { throw new StoreError('timeout', REDIS_TOKEN + TARGET); },
  });
  const result = await h.get(VALID_ID);
  expectPrivateHtml(result, 503);
  const html = await result.text();
  assertRedacted(html);
  assert.match(html, /Try opening this report again later/);
  assert.ok(!html.includes(VALID_ID));
  assert.deepEqual(h.stages, ['get-share']);
});

test('keeps a successful result when share creation hits the cap or has an ambiguous response', async () => {
  for (const limited of [true, false]) {
    const h = makeHarness({ redis: async (stage, command, run, fake) => {
      if (stage !== 'share') return run();
      if (limited) {
        fake.setRaw(String(command[3]), '100', null);
        return run();
      }
      await run();
      throw new StoreError('timeout', REDIS_TOKEN);
    } });
    const result = await h.post(auditRequest({ url: TARGET, share: true }));
    assert.equal(result.status, 200);
    const text = await result.text();
    assertRedacted(text);
    const { audit, share } = JSON.parse(text) as AuditResponse;
    assert.equal(audit.status, 'complete');
    assert.deepEqual(share, { status: 'unavailable', reason: limited ? 'rate_limited' : 'store_unavailable' });
    assert.equal(h.stages.filter((stage) => stage === 'share').length, 1);
  }
});

test('validates persisted DTOs and strips uncontracted fields from cache and report output', async () => {
  const contaminated = {
    ...completeSnapshot(),
    rawProviderBody: API_KEY,
    target: { ...completeSnapshot().target, privatePath: TARGET },
    health: { ...completeSnapshot().health, internal: REDIS_TOKEN },
  };
  const h = makeHarness({ redis: async (stage, _command, run) =>
    stage === 'get-share' || stage === 'cache' ? JSON.stringify(contaminated) : run(),
  });
  const hit = await h.post(auditRequest());
  assert.equal(hit.status, 200);
  const json = await hit.text();
  assertRedacted(json);
  assert.deepEqual((JSON.parse(json) as AuditResponse).audit, completeSnapshot());
  const report = await h.get(VALID_ID);
  expectPrivateHtml(report, 200);
  assertRedacted(await report.text());

  for (const broken of [
    { ...contaminated, source: 'demo' },
    { ...contaminated, target: { ...contaminated.target, auditedOrigin: TARGET } },
    { ...contaminated, categories: {} },
    { ...contaminated, health: { status: 'complete', score: 0, coveragePercent: 100 } },
    { ...contaminated, recommendations: [{
      signalId: 'image-alt', priority: 'high', title: '<script>' + API_KEY, impact: 'unsafe', action: 'unsafe',
    }] },
  ]) {
    const corrupt = makeHarness({ redis: async (stage, _command, run) =>
      stage === 'get-share' || stage === 'cache' ? JSON.stringify(broken) : run(),
    });
    await expectAuditError(await corrupt.post(auditRequest()), 503, 'DEPENDENCY_UNAVAILABLE');
    const unavailable = await corrupt.get(VALID_ID);
    expectPrivateHtml(unavailable, 404);
    assertRedacted(await unavailable.text());
    assert.deepEqual(corrupt.stages, ['ip', 'cache', 'get-share']);
  }
});

test('keeps reports with the exact legacy HSTS copy readable and projects current wording', async () => {
  const snapshot = completeSnapshot();
  snapshot.security.strongHsts = { status: 'needs_attention' };
  snapshot.recommendations = selectRecommendations({ signals: {}, security: snapshot.security });
  snapshot.recommendations[0].impact = 'Browsers cannot be instructed to require HTTPS on future visits.';
  const h = makeHarness({
    redis: async (stage, _command, run) => stage === 'get-share' ? JSON.stringify(snapshot) : run(),
  });
  const response = await h.get(VALID_ID);
  expectPrivateHtml(response, 200);
  const html = await response.text();
  assert.match(html, /short or incomplete HSTS policy/);
  assert.doesNotMatch(html, /Browsers cannot be instructed/);
});

test('accepts an aggregate that can only be reproduced from unrounded category values', async () => {
  const original = completeSnapshot();
  const category = (value: number) => ({ status: 'available', value } as const);
  const snapshot = buildAuditSnapshot({
    ...original,
    rawCategories: {
      performance: category(0.7251), accessibility: category(0.9351),
      seo: category(0.8351), bestPractices: category(0.6451),
    },
    signals: {},
  });
  assert.deepEqual(snapshot.health, { status: 'complete', score: 78, coveragePercent: 100 });
  assert.deepEqual(Object.values(snapshot.categories).map((item) => item.status === 'available' ? item.value : null),
    [73, 94, 84, 65]);
  const h = makeHarness({
    redis: async (stage, _command, run) => stage === 'get-share' ? JSON.stringify(snapshot) : run(),
  });
  expectPrivateHtml(await h.get(VALID_ID), 200);
});

test('renders partial and unavailable scores through the same script-free report sheet', async () => {
  const unavailable = partialSnapshot();
  const partial = {
    ...unavailable,
    categories: {
      ...unavailable.categories,
      accessibility: { status: 'available', value: 80 },
      bestPractices: { status: 'unavailable', reason: 'not_reported' },
    },
    health: { status: 'partial', score: 80, coveragePercent: 60 },
  };
  for (const [snapshot, expected] of [
    [partial, /Partial score · 60% coverage/],
    [unavailable, /Health score unavailable/],
  ] as const) {
    const h = makeHarness({ redis: async (phase, _command, run) =>
      phase === 'get-share' ? JSON.stringify(snapshot) : run() });
    const response = await h.get(VALID_ID);
    expectPrivateHtml(response, 200);
    const html = await response.text();
    assert.match(html, /class="report-sheet-sheet"/);
    assert.match(html, expected);
    assert.match(html, /Partial audit/);
    assert.match(html, /Lab diagnostics/);
    assert.match(html, /Security signals/);
    assert.match(html, /href="#method"/);
    assert.match(html, /id="method"/);
    assert.match(html, /\/sitepulse-report\/components\.css/);
    assert.doesNotMatch(html, /<script\b|\sstyle=|<iframe\b/);
    assert.deepEqual(h.stages, ['get-share']);
  }
});

test('consultation URL enables a safe link and retrieval never re-runs PSI', async () => {
  const url = 'https://vercuno.fixture.dev/consult';
  const h = makeHarness({
    env: { CONSULTATION_URL: url },
    redis: async (stage, _command, run) => stage === 'get-share' ? JSON.stringify(completeSnapshot()) : run(),
  });
  for (const attempt of [1, 2]) {
    const response = await h.get(VALID_ID);
    expectPrivateHtml(response, 200);
    const html = await response.text();
    assert.match(html, /href="https:\/\/vercuno\.fixture\.dev\/consult" target="_blank" rel="noopener noreferrer"/);
    assert.doesNotMatch(html, /<script\b|\sstyle=|<iframe\b/);
    assert.deepEqual(h.stages, Array(attempt).fill('get-share'));
  }
});

test('all shared HTTP outcomes preserve security headers and generic error content', async () => {
  const h = makeHarness({ redis: async (stage, _command, run) => {
    if (stage === 'get-share') throw new StoreError('unavailable', 'private test sentinel');
    return run();
  } });
  for (const [id, status] of [['invalid', 404], [VALID_ID, 503]] as const) {
    const response = await h.get(id);
    expectPrivateHtml(response, status);
    const html = await response.text();
    assert.doesNotMatch(html, /private test sentinel|<script\b|\sstyle=/);
    assert.match(html, status === 404 ? /Report not found/ : /Report temporarily unavailable/);
  }
  assert.deepEqual(h.stages, ['get-share']);
});
