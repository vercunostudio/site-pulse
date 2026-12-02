/**
 * Assembles the public AuditSnapshot (docs/API_CONTRACTS.md) from a
 * normalized PSI audit (WP03) or the labeled demo fixture.
 *
 * Pure functions, no network. The three report layers stay distinct:
 * observations are the lab diagnostics, limitations are the unavailable
 * categories with their coverage, and actions are the catalog recommendations.
 * Security checks are reported as measured and never folded into the score.
 */
import type { AuditSnapshot, Category, Metric, SecurityCheck } from '../contracts';
import { selectRecommendations, type AuditSignalId } from './recommendations';
import { computeHealth, displayScore } from './scoring';

export type AuditInput = {
  source: 'psi' | 'demo';
  strategy: 'mobile';
  observedAt: string;
  target: { submittedOrigin: string; auditedOrigin: string };
  lighthouseVersion: string;
  /** Raw [0, 1] category measurements, kept at original precision for the aggregate. */
  rawCategories: Record<Category, Metric>;
  lab: { lcpMs: Metric; cls: Metric; tbtMs: Metric };
  security: { https: SecurityCheck; strongHsts: SecurityCheck };
  signals: Partial<Record<AuditSignalId, number>>;
};

function toDisplayCategory(metric: Metric): Metric {
  return metric.status === 'available'
    ? { status: 'available', value: displayScore(metric.value) }
    : metric;
}

export function buildAuditSnapshot(input: AuditInput): AuditSnapshot {
  const health = computeHealth(input.rawCategories);
  const categories = Object.fromEntries(
    Object.entries(input.rawCategories).map(([category, metric]) => [
      category,
      toDisplayCategory(metric),
    ]),
  ) as Record<Category, Metric>;

  const recommendations = selectRecommendations({
    signals: input.signals,
    security: input.security,
  });

  return {
    schemaVersion: 1,
    scoringVersion: 'sitepulse-v1',
    source: input.source,
    strategy: 'mobile',
    // The contract defines complete as exactly four available categories.
    status: health.status === 'complete' ? 'complete' : 'partial',
    observedAt: input.observedAt,
    target: input.target,
    lighthouseVersion: input.lighthouseVersion,
    categories,
    lab: input.lab,
    security: input.security,
    health,
    recommendations,
  };
}
