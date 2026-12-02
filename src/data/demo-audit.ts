/**
 * Labeled demo fixture for /demo (docs/API_CONTRACTS.md): complete sample
 * data with source 'demo', built through the same deterministic pipeline as
 * live audits. No provider, no network, no share IDs.
 */
import { buildAuditSnapshot, type AuditInput } from '../lib/audit';

const DEMO_INPUT: AuditInput = {
  source: 'demo',
  strategy: 'mobile',
  observedAt: '2026-01-15T08:00:00.000Z',
  target: {
    submittedOrigin: 'https://demo.sitepulse.example',
    auditedOrigin: 'https://demo.sitepulse.example',
  },
  lighthouseVersion: '13.2.0',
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
  security: {
    https: { status: 'pass' },
    strongHsts: { status: 'needs_attention' },
  },
  signals: {
    'largest-contentful-paint': 0.62,
    'total-blocking-time': 0.44,
    'cumulative-layout-shift': 0.88,
    'image-alt': 1,
    'color-contrast': 0.48,
    'document-title': 1,
    'meta-description': 0,
  },
};

export const demoAudit = buildAuditSnapshot(DEMO_INPUT);
