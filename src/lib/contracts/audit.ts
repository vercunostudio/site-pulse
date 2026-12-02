/**
 * Shared API contracts for SitePulse v1.
 *
 * Source of truth: docs/API_CONTRACTS.md. These types are consumed by
 * frontend, audit, server and renderer packages. Contract changes must be
 * coordinated with the plan owner before landing (see AGENTS.md).
 */

export type AuditRequest = { url: string; share?: boolean; includeAi?: boolean };

export type Category = 'performance' | 'accessibility' | 'seo' | 'bestPractices';

export type MissingReason = 'not_reported' | 'invalid_data' | 'not_applicable';

export type Metric =
  | { status: 'available'; value: number }
  | { status: 'unavailable'; reason: MissingReason };

export type SecurityCheck =
  | { status: 'pass' | 'needs_attention' }
  | { status: 'unavailable'; reason: MissingReason };

export type HealthScore =
  | { status: 'complete' | 'partial'; score: number; coveragePercent: number }
  | { status: 'unavailable'; reason: 'insufficient_coverage'; coveragePercent: number };

export type SignalId =
  | 'largest-contentful-paint'
  | 'total-blocking-time'
  | 'cumulative-layout-shift'
  | 'image-alt'
  | 'color-contrast'
  | 'document-title'
  | 'meta-description'
  | 'is-on-https'
  | 'has-hsts';

export type Recommendation = {
  signalId: SignalId;
  priority: 'high' | 'medium';
  title: string;
  impact: string;
  action: string;
};

export type AuditSnapshot = {
  schemaVersion: 1;
  scoringVersion: 'sitepulse-v1';
  source: 'psi' | 'demo';
  strategy: 'mobile';
  status: 'complete' | 'partial';
  observedAt: string;
  target: { submittedOrigin: string; auditedOrigin: string };
  lighthouseVersion: string;
  categories: Record<Category, Metric>;
  lab: { lcpMs: Metric; cls: Metric; tbtMs: Metric };
  security: { https: SecurityCheck; strongHsts: SecurityCheck };
  health: HealthScore;
  recommendations: Recommendation[];
};

export type ShareOutcome =
  | { status: 'not_requested' }
  | { status: 'created'; path: `/r/${string}`; expiresAt: string }
  | { status: 'unavailable'; reason: 'rate_limited' | 'store_unavailable' };

export type AiOutcome =
  | { status: 'not_requested' }
  | { status: 'available'; suggestions: Array<{ signalId: SignalId; action: string }> }
  | {
      status: 'unavailable';
      reason: 'disabled' | 'no_findings' | 'rate_limited' | 'provider_error';
    };

export type AuditResponse = {
  audit: AuditSnapshot & { source: 'psi' };
  cache: 'hit' | 'miss';
  share: ShareOutcome;
  ai: AiOutcome;
};

export type AuditErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_ORIGIN'
  | 'BODY_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'TARGET_NOT_PUBLIC'
  | 'TARGET_UNVERIFIABLE'
  | 'FINAL_TARGET_REJECTED'
  | 'AUDIT_IN_PROGRESS'
  | 'RATE_LIMITED'
  | 'AUDITS_DISABLED'
  | 'DEPENDENCY_UNAVAILABLE'
  | 'PSI_UNAVAILABLE'
  | 'AUDIT_FAILED'
  | 'UPSTREAM_TIMEOUT'
  | 'INTERNAL_ERROR';

export type AuditErrorResponse = {
  error: { code: AuditErrorCode; message: string; requestId: string };
};
