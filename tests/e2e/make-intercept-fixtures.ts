/**
 * Generates contract-valid AuditResponse payloads for Playwright response
 * interception (WP06D: "UI diuji dengan response interception"). The payloads
 * are built by the real deterministic pipeline — never invented by hand — and
 * are test-only artifacts outside the repository.
 */
import { writeFileSync } from 'node:fs';
import { buildAuditSnapshot, type AuditInput } from '../../src/lib/audit';
import type { AuditResponse } from '../../src/lib/contracts';

const OUT_DIR = process.argv[2];
if (!OUT_DIR) throw new Error('usage: tsx scripts/make-intercept-fixtures.ts <out-dir>');

const base: Omit<AuditInput, 'rawCategories' | 'lab' | 'security' | 'signals'> = {
  source: 'psi',
  strategy: 'mobile',
  observedAt: '2026-12-03T08:30:09.123Z',
  target: { submittedOrigin: 'https://fixture-site.dev', auditedOrigin: 'https://fixture-site.dev' },
  lighthouseVersion: '13.2.0',
};

const complete = buildAuditSnapshot({
  ...base,
  rawCategories: {
    performance: { status: 'available', value: 0.72 },
    accessibility: { status: 'available', value: 0.94 },
    seo: { status: 'available', value: 0.83 },
    bestPractices: { status: 'available', value: 0.65 },
  },
  lab: {
    lcpMs: { status: 'available', value: 2610.5 },
    cls: { status: 'available', value: 0.04 },
    tbtMs: { status: 'available', value: 240 },
  },
  security: { https: { status: 'pass' }, strongHsts: { status: 'needs_attention' } },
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

const partial = buildAuditSnapshot({
  ...base,
  rawCategories: {
    performance: { status: 'available', value: 0.72 },
    accessibility: { status: 'available', value: 0.94 },
    seo: { status: 'unavailable', reason: 'not_reported' },
    bestPractices: { status: 'unavailable', reason: 'not_reported' },
  },
  lab: {
    lcpMs: { status: 'available', value: 2610.5 },
    cls: { status: 'unavailable', reason: 'not_reported' },
    tbtMs: { status: 'unavailable', reason: 'not_reported' },
  },
  security: { https: { status: 'pass' }, strongHsts: { status: 'unavailable', reason: 'not_applicable' } },
  signals: {
    'largest-contentful-paint': 0.62,
    'image-alt': 0,
    'color-contrast': 0.4,
  },
});

function respond(audit: AuditResponse['audit'], cache: AuditResponse['cache']): AuditResponse {
  return { audit, cache, share: { status: 'not_requested' }, ai: { status: 'not_requested' } };
}

// buildAuditSnapshot returns the contract union (`source: 'psi' | 'demo'`);
// every snapshot built here is constructed with `source: 'psi'`, which is
// exactly what the wire contract requires, so the narrowing cast is sound.
const completeWire = complete as AuditResponse['audit'];
const partialWire = partial as AuditResponse['audit'];

const payloads: Record<string, { status: number; headers?: Record<string, string>; body: unknown }> = {
  'complete-miss.json': { status: 200, body: respond(completeWire, 'miss') },
  'complete-hit.json': { status: 200, body: respond(completeWire, 'hit') },
  'partial.json': { status: 200, body: respond(partialWire, 'miss') },
  'complete-with-share.json': {
    status: 200,
    body: {
      ...respond(completeWire, 'miss'),
      share: { status: 'created', path: '/r/Zx5qR9tLpW2vBn8kMj3fAw', expiresAt: '2026-12-10T08:30:09.123Z' },
    },
  },
  'share-store-unavailable.json': {
    status: 200,
    body: { ...respond(completeWire, 'miss'), share: { status: 'unavailable', reason: 'store_unavailable' } },
  },
  'disabled.json': {
    status: 503,
    body: { error: { code: 'AUDITS_DISABLED', message: 'Live audits are currently disabled.', requestId: '6f1c2a90-1b2c-4d3e-8f4a-9b0c1d2e3f4a' } },
  },
  'timeout.json': {
    status: 504,
    body: { error: { code: 'UPSTREAM_TIMEOUT', message: 'The audit took too long. Try again later.', requestId: '6f1c2a90-1b2c-4d3e-8f4a-9b0c1d2e3f4a' } },
  },
  'rate-limited.json': {
    status: 429,
    headers: { 'retry-after': '90' },
    body: { error: { code: 'RATE_LIMITED', message: 'The audit limit has been reached. Try again later.', requestId: '6f1c2a90-1b2c-4d3e-8f4a-9b0c1d2e3f4a' } },
  },
  'in-progress.json': {
    status: 409,
    headers: { 'retry-after': '125' },
    body: { error: { code: 'AUDIT_IN_PROGRESS', message: 'An audit for this page is already running.', requestId: '6f1c2a90-1b2c-4d3e-8f4a-9b0c1d2e3f4a' } },
  },
  'dependency.json': {
    status: 503,
    body: { error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'The audit service is temporarily unavailable. Try again later.', requestId: '6f1c2a90-1b2c-4d3e-8f4a-9b0c1d2e3f4a' } },
  },
  'target-rejected.json': {
    status: 422,
    body: { error: { code: 'TARGET_NOT_PUBLIC', message: 'Enter a public website URL.', requestId: '6f1c2a90-1b2c-4d3e-8f4a-9b0c1d2e3f4a' } },
  },
};

for (const [name, payload] of Object.entries(payloads)) {
  writeFileSync(`${OUT_DIR}/${name}`, JSON.stringify(payload));
  console.log(name, JSON.stringify(payload.body).length, 'bytes');
}
