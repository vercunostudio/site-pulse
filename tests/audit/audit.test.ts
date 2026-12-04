import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CATEGORY_WEIGHTS,
  RECOMMENDATION_LIMIT,
  buildAuditSnapshot,
  computeHealth,
  selectRecommendations,
  type AuditInput,
} from '../../src/lib/audit';
import { demoAudit } from '../../src/data/demo-audit';
import type { Metric, MissingReason } from '../../src/lib/contracts';

const available = (value: number): Metric => ({ status: 'available', value });
const missing = (reason: MissingReason): Metric => ({ status: 'unavailable', reason });

function baseInput(overrides: Partial<AuditInput> = {}): AuditInput {
  return {
    source: 'psi',
    strategy: 'mobile',
    observedAt: '2026-11-10T08:30:09.123Z',
    target: {
      submittedOrigin: 'https://fixture-site.dev',
      auditedOrigin: 'https://www.fixture-site.dev',
    },
    lighthouseVersion: '13.2.0',
    rawCategories: {
      performance: available(0.8),
      accessibility: available(0.9),
      seo: missing('not_reported'),
      bestPractices: available(0.7),
    },
    lab: { lcpMs: available(2114.25), cls: available(0), tbtMs: available(0) },
    security: { https: { status: 'pass' }, strongHsts: { status: 'pass' } },
    signals: {},
    ...overrides,
  };
}

test('matches the worked example from the specification: 0.80, 0.90, —, 0.70 gives 81/100 at 80% coverage', () => {
  const snapshot = buildAuditSnapshot(baseInput());
  assert.deepEqual(snapshot.categories, {
    performance: { status: 'available', value: 80 },
    accessibility: { status: 'available', value: 90 },
    seo: { status: 'unavailable', reason: 'not_reported' },
    bestPractices: { status: 'available', value: 70 },
  });
  assert.deepEqual(snapshot.health, { status: 'partial', score: 81, coveragePercent: 80 });
  assert.equal(snapshot.status, 'partial');
});

test('weights follow sitepulse-v1', () => {
  assert.deepEqual(CATEGORY_WEIGHTS, { performance: 35, accessibility: 25, seo: 20, bestPractices: 20 });
});

test('all categories available produces a complete health score with display rounding', () => {
  const snapshot = buildAuditSnapshot(baseInput({
    rawCategories: {
      performance: available(0.835), // round(83.5) with IEEE doubles -> 84
      accessibility: available(0.905), // round(90.5) -> 91
      seo: available(1),
      bestPractices: available(0.6),
    },
  }));
  assert.deepEqual(snapshot.categories, {
    performance: { status: 'available', value: 84 },
    accessibility: { status: 'available', value: 91 },
    seo: { status: 'available', value: 100 },
    bestPractices: { status: 'available', value: 60 },
  });
  // round(100 × (0.835·35 + 0.905·25 + 1·20 + 0.6·20) / 100) = round(84.075) = 84
  assert.deepEqual(snapshot.health, { status: 'complete', score: 84, coveragePercent: 100 });
  assert.equal(snapshot.status, 'complete');
});

test('coverage exactly 60% with two categories is eligible; 45% is not', () => {
  // performance(35) + accessibility(25) = 60% -> partial score
  const eligible = computeHealth({
    performance: available(0.5),
    accessibility: available(0.5),
    seo: missing('not_reported'),
    bestPractices: missing('not_reported'),
  });
  assert.deepEqual(eligible, { status: 'partial', score: 50, coveragePercent: 60 });

  // accessibility(25) + bestPractices(20) = 45% -> unavailable
  const ineligible = computeHealth({
    performance: missing('not_reported'),
    accessibility: available(0.9),
    seo: missing('not_reported'),
    bestPractices: available(0.9),
  });
  assert.deepEqual(ineligible, { status: 'unavailable', reason: 'insufficient_coverage', coveragePercent: 45 });
});

test('no valid categories are reported as unavailable with zero coverage', () => {
  const snapshot = buildAuditSnapshot(baseInput({
    rawCategories: {
      performance: missing('invalid_data'),
      accessibility: missing('invalid_data'),
      seo: missing('invalid_data'),
      bestPractices: missing('invalid_data'),
    },
  }));
  assert.deepEqual(snapshot.health, { status: 'unavailable', reason: 'insufficient_coverage', coveragePercent: 0 });
  assert.equal(snapshot.status, 'partial');
  assert.deepEqual(snapshot.categories.performance, { status: 'unavailable', reason: 'invalid_data' });
});

test('legitimate zero scores are preserved and count toward the aggregate', () => {
  const snapshot = buildAuditSnapshot(baseInput({
    rawCategories: {
      performance: available(0),
      accessibility: available(0.9),
      seo: missing('not_reported'),
      bestPractices: missing('not_reported'),
    },
  }));
  assert.deepEqual(snapshot.categories.performance, { status: 'available', value: 0 });
  // round(100 × (0·35 + 0.9·25) / 60) = round(37.5) = 38
  assert.deepEqual(snapshot.health, { status: 'partial', score: 38, coveragePercent: 60 });
});

test('health rounds only the aggregate: original precision is kept until then', () => {
  // round(100 × (0.72·35 + 0.94·25 + 0.83·20 + 0.65·20) / 100) = round(78.3) = 78
  const health = computeHealth({
    performance: available(0.72),
    accessibility: available(0.94),
    seo: available(0.83),
    bestPractices: available(0.65),
  });
  assert.deepEqual(health, { status: 'complete', score: 78, coveragePercent: 100 });
});

test('unavailable metrics are never treated as zero and pass through with their reason', () => {
  const snapshot = buildAuditSnapshot(baseInput({
    rawCategories: {
      performance: available(0.8),
      accessibility: missing('invalid_data'),
      seo: missing('not_applicable'),
      bestPractices: missing('not_reported'),
    },
  }));
  assert.deepEqual(snapshot.categories, {
    performance: { status: 'available', value: 80 },
    accessibility: { status: 'unavailable', reason: 'invalid_data' },
    seo: { status: 'unavailable', reason: 'not_applicable' },
    bestPractices: { status: 'unavailable', reason: 'not_reported' },
  });
  // Only performance(35) is available: 35% < 60% -> unavailable
  assert.deepEqual(snapshot.health, { status: 'unavailable', reason: 'insufficient_coverage', coveragePercent: 35 });
});

test('lab diagnostics are observations and pass through unchanged', () => {
  const lab = { lcpMs: available(2114.25), cls: available(0), tbtMs: missing('not_reported') };
  const snapshot = buildAuditSnapshot(baseInput({ lab }));
  assert.deepEqual(snapshot.lab, lab);
});

test('security checks are reported as measured and never folded into the health score', () => {
  const snapshot = buildAuditSnapshot(baseInput({
    security: { https: { status: 'needs_attention' }, strongHsts: { status: 'unavailable', reason: 'not_applicable' } },
  }));
  assert.deepEqual(snapshot.security, {
    https: { status: 'needs_attention' },
    strongHsts: { status: 'unavailable', reason: 'not_applicable' },
  });
  // Same input as the worked example: security findings do not move the score.
  assert.deepEqual(snapshot.health, { status: 'partial', score: 81, coveragePercent: 80 });
});

test('HTTPS is pinned first within high priority, then lowest audit score, then ID', () => {
  const recommendations = selectRecommendations({
    signals: {
      'total-blocking-time': 0.2,
      'largest-contentful-paint': 0.1,
      'color-contrast': 0.6,
    },
    security: { https: { status: 'needs_attention' }, strongHsts: { status: 'needs_attention' } },
  });
  assert.deepEqual(recommendations.map((item) => item.signalId), [
    'is-on-https',
    'largest-contentful-paint',
    'total-blocking-time',
    'has-hsts',
    'color-contrast',
  ]);
  assert.deepEqual(recommendations.map((item) => item.priority), [
    'high', 'high', 'high', 'medium', 'medium',
  ]);
});

test('threshold boundaries: 0.90 is excluded, 0.50 stays medium, 0 is a high candidate', () => {
  const recommendations = selectRecommendations({
    signals: {
      'document-title': 0.9, // not a candidate
      'meta-description': 0.50, // medium
      'image-alt': 0, // high
      'cumulative-layout-shift': 0.899, // medium
    },
    security: { https: { status: 'pass' }, strongHsts: { status: 'pass' } },
  });
  assert.deepEqual(recommendations.map((item) => [item.signalId, item.priority]), [
    ['image-alt', 'high'],
    ['meta-description', 'medium'],
    ['cumulative-layout-shift', 'medium'],
  ]);
});

test('equal scores tie-break lexically by signal ID', () => {
  const recommendations = selectRecommendations({
    signals: {
      'total-blocking-time': 0.3,
      'image-alt': 0.3,
      'color-contrast': 0.3,
    },
    security: { https: { status: 'pass' }, strongHsts: { status: 'pass' } },
  });
  assert.deepEqual(recommendations.map((item) => item.signalId), [
    'color-contrast',
    'image-alt',
    'total-blocking-time',
  ]);
});

test('at most five recommendations are returned', () => {
  const recommendations = selectRecommendations({
    signals: {
      'largest-contentful-paint': 0.1,
      'total-blocking-time': 0.2,
      'cumulative-layout-shift': 0.3,
      'image-alt': 0.4,
      'color-contrast': 0.6,
      'document-title': 0.7,
      'meta-description': 0.8,
    },
    security: { https: { status: 'pass' }, strongHsts: { status: 'pass' } },
  });
  assert.equal(recommendations.length, RECOMMENDATION_LIMIT);
  assert.deepEqual(recommendations.map((item) => item.signalId), [
    'largest-contentful-paint',
    'total-blocking-time',
    'cumulative-layout-shift',
    'image-alt',
    'color-contrast',
  ]);
});

test('every recommendation carries catalog title, impact and action', () => {
  const recommendations = selectRecommendations({
    signals: { 'image-alt': 0 },
    security: { https: { status: 'pass' }, strongHsts: { status: 'pass' } },
  });
  assert.deepEqual(recommendations, [{
    signalId: 'image-alt',
    priority: 'high',
    title: 'Images are missing alt text',
    impact: 'Screen-reader users cannot tell what important images show.',
    action: 'Describe content images with alt text and mark decorative images as empty.',
  }]);
});

test('a healthy audit yields no recommendations', () => {
  const recommendations = selectRecommendations({
    signals: {
      'largest-contentful-paint': 1,
      'total-blocking-time': 0.95,
      'cumulative-layout-shift': 0.9, // 0.90 is excluded
      'image-alt': 1,
      'color-contrast': 1,
      'document-title': 1,
      'meta-description': 1,
    },
    security: { https: { status: 'pass' }, strongHsts: { status: 'pass' } },
  });
  assert.deepEqual(recommendations, []);
});

test('security recommendation text stays tied to the passive checks', () => {
  const [https, hsts] = selectRecommendations({
    signals: {},
    security: { https: { status: 'needs_attention' }, strongHsts: { status: 'needs_attention' } },
  });
  // A failing is-on-https audit means insecure requests were detected.
  assert.equal(https.title, 'Insecure requests were detected');
  // A failing has-hsts audit must not be read as a missing header.
  assert.equal(hsts.title, 'Strong HSTS was not detected');
  assert.match(hsts.impact, /short or incomplete HSTS policy/);
  assert.match(hsts.action, /Strict-Transport-Security/);
  assert.deepEqual(selectRecommendations({
    signals: {},
    security: { https: { status: 'pass' }, strongHsts: { status: 'unavailable', reason: 'not_reported' } },
  }), []);
});

test('output is deterministic across repeated builds', () => {
  const input = baseInput({
    signals: { 'total-blocking-time': 0.44, 'color-contrast': 0.48, 'meta-description': 0 },
    security: { https: { status: 'pass' }, strongHsts: { status: 'needs_attention' } },
  });
  const first = buildAuditSnapshot(input);
  const second = buildAuditSnapshot(input);
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  assert.deepEqual(selectRecommendations({
    signals: input.signals, security: input.security,
  }), selectRecommendations({
    signals: input.signals, security: input.security,
  }));
});

test('the demo fixture is a complete labeled sample built by the same pipeline', () => {
  assert.equal(demoAudit.source, 'demo');
  assert.equal(demoAudit.status, 'complete');
  assert.equal(demoAudit.schemaVersion, 1);
  assert.equal(demoAudit.scoringVersion, 'sitepulse-v1');
  assert.equal(demoAudit.strategy, 'mobile');
  assert.deepEqual(demoAudit.categories, {
    performance: { status: 'available', value: 72 },
    accessibility: { status: 'available', value: 94 },
    seo: { status: 'available', value: 83 },
    bestPractices: { status: 'available', value: 65 },
  });
  assert.deepEqual(demoAudit.health, { status: 'complete', score: 78, coveragePercent: 100 });
  assert.deepEqual(demoAudit.security, { https: { status: 'pass' }, strongHsts: { status: 'needs_attention' } });
  assert.deepEqual(demoAudit.recommendations.map((item) => item.signalId), [
    'meta-description',
    'total-blocking-time',
    'color-contrast',
    'has-hsts',
    'largest-contentful-paint',
  ]);
  // Deterministic fixture: rebuilding through the pipeline matches byte for byte.
  const rebuilt = buildAuditSnapshot({
    source: 'demo',
    strategy: 'mobile',
    observedAt: demoAudit.observedAt,
    target: demoAudit.target,
    lighthouseVersion: demoAudit.lighthouseVersion,
    rawCategories: {
      performance: available(0.72),
      accessibility: available(0.94),
      seo: available(0.83),
      bestPractices: available(0.65),
    },
    lab: demoAudit.lab,
    security: demoAudit.security,
    signals: {
      'largest-contentful-paint': 0.62,
      'total-blocking-time': 0.44,
      'cumulative-layout-shift': 0.88,
      'image-alt': 1,
      'color-contrast': 0.48,
      'document-title': 1,
      'meta-description': 0,
    },
  });
  assert.equal(JSON.stringify(rebuilt), JSON.stringify(demoAudit));
});
