import {
  CATEGORY_ORDER,
  MIN_CATEGORIES_FOR_HEALTH,
  MIN_COVERAGE_PERCENT,
  RECOMMENDATION_LIMIT,
  availableCategories,
  coveragePercentOf,
  selectRecommendations,
} from './index';
import type { AuditResponse, AuditSnapshot, HealthScore, Metric, MissingReason, Recommendation, SecurityCheck } from '../contracts';

const LAB_KEYS = ['lcpMs', 'cls', 'tbtMs'] as const;
const SECURITY_KEYS = ['https', 'strongHsts'] as const;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const NOT_REPORTED = { status: 'unavailable', reason: 'not_reported' } as const;
const LEGACY_HSTS_IMPACT = 'Browsers cannot be instructed to require HTTPS on future visits.';

function isMissingReason(value: unknown): value is MissingReason {
  return value === 'not_reported' || value === 'invalid_data' || value === 'not_applicable';
}

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

function readMetric(input: unknown, category = false): Metric | null {
  if (!isRecord(input)) return null;
  if (input.status === 'unavailable' && isMissingReason(input.reason)) {
    return { status: 'unavailable', reason: input.reason };
  }
  if (input.status !== 'available' || typeof input.value !== 'number'
    || !Number.isFinite(input.value) || input.value < 0 || (category && !isScore(input.value))) {
    return null;
  }
  return { status: 'available', value: input.value };
}

function readSecurityCheck(input: unknown): SecurityCheck | null {
  if (!isRecord(input)) return null;
  if (input.status === 'pass' || input.status === 'needs_attention') return { status: input.status };
  if (input.status === 'unavailable' && isMissingReason(input.reason)) {
    return { status: 'unavailable', reason: input.reason };
  }
  return null;
}

function selectFields<Key extends string, Value>(
  input: unknown,
  keys: readonly Key[],
  project: (input: unknown) => Value | null,
): Record<Key, Value> | null {
  if (!isRecord(input)) return null;
  const fields = keys.map((key) => [key, project(input[key])] as const);
  if (fields.some(([, value]) => value === null)) return null;
  return Object.fromEntries(fields) as Record<Key, Value>;
}

export function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

export function isTimestamp(input: unknown): input is string {
  if (typeof input !== 'string') return false;
  const date = new Date(input);
  return Number.isFinite(date.getTime()) && date.toISOString() === input;
}

function readHealth(
  input: unknown,
  status: AuditSnapshot['status'],
  available: ReturnType<typeof availableCategories>,
): HealthScore | null {
  const coveragePercent = coveragePercentOf(available);
  if (!isRecord(input) || input.coveragePercent !== coveragePercent) return null;
  if (available.length < MIN_CATEGORIES_FOR_HEALTH || coveragePercent < MIN_COVERAGE_PERCENT) {
    return input.status === 'unavailable' && input.reason === 'insufficient_coverage'
      ? { status: 'unavailable', reason: 'insufficient_coverage', coveragePercent }
      : null;
  }
  if (input.status !== status || !isScore(input.score)) return null;

  // Display categories lost up to half a point before storage. Keep both
  // rounding boundaries inclusive to tolerate floating-point ties at the source.
  const lower = available.reduce((sum, { raw, weight }) => sum + Math.max(0, raw - 0.5) * weight, 0);
  const upper = available.reduce((sum, { raw, weight }) => sum + Math.min(100, raw + 0.5) * weight, 0);
  const tolerance = 100 * Number.EPSILON;
  if (input.score < Math.round(lower / coveragePercent - tolerance)
    || input.score > Math.round(upper / coveragePercent + tolerance)) return null;

  return { status, score: input.score, coveragePercent };
}

function readRecommendations(input: unknown, security: AuditSnapshot['security']): Recommendation[] | null {
  if (!Array.isArray(input) || input.length > RECOMMENDATION_LIMIT) return null;
  const recommendations = new Map<string, Recommendation>();
  for (const item of input as unknown[]) {
    if (!isRecord(item) || typeof item.signalId !== 'string' || recommendations.has(item.signalId)
      || (item.priority !== 'high' && item.priority !== 'medium')) return null;

    const id = item.signalId;
    // Resolve text through WP04's catalog to keep stored content outside the public response.
    const [known] = selectRecommendations({
      signals: id === 'is-on-https' || id === 'has-hsts' ? {} : { [id]: item.priority === 'high' ? 0 : 0.5 },
      security: {
        https: id === 'is-on-https' ? security.https : NOT_REPORTED,
        strongHsts: id === 'has-hsts' ? security.strongHsts : NOT_REPORTED,
      },
    });
    if (!known?.title || item.priority !== known.priority || item.title !== known.title
      || item.action !== known.action) return null;
    // Existing reports may carry the exact previous copy. Always emit the current catalog text.
    if (item.impact !== known.impact && (id !== 'has-hsts' || item.impact !== LEGACY_HSTS_IMPACT)) return null;
    recommendations.set(id, known);
  }
  return [...recommendations.values()];
}

/** Validate and project the live DTO. The caller supplies its origin policy. */
export function readLiveSnapshot(
  input: unknown,
  isCanonicalAuditOrigin: (origin: unknown) => origin is string,
): AuditResponse['audit'] | null {
  if (!isRecord(input) || input.schemaVersion !== 1 || input.scoringVersion !== 'sitepulse-v1'
    || input.source !== 'psi' || input.strategy !== 'mobile'
    || !isTimestamp(input.observedAt) || typeof input.lighthouseVersion !== 'string'
    || input.lighthouseVersion.length > 64 || !VERSION.test(input.lighthouseVersion)) return null;

  const { target } = input;
  if (!isRecord(target) || !isCanonicalAuditOrigin(target.submittedOrigin)
    || !isCanonicalAuditOrigin(target.auditedOrigin)) return null;

  const categories = selectFields(input.categories, CATEGORY_ORDER, (metric) => readMetric(metric, true));
  const lab = selectFields(input.lab, LAB_KEYS, readMetric);
  const security = selectFields(input.security, SECURITY_KEYS, readSecurityCheck);
  if (!categories || !lab || !security) return null;

  const available = availableCategories(categories);
  if (available.length === 0) return null;
  const status = available.length === CATEGORY_ORDER.length ? 'complete' : 'partial';
  if (input.status !== status) return null;
  const health = readHealth(input.health, status, available);
  const recommendations = readRecommendations(input.recommendations, security);
  if (!health || !recommendations) return null;

  return {
    schemaVersion: 1,
    scoringVersion: 'sitepulse-v1',
    source: 'psi',
    strategy: 'mobile',
    status,
    observedAt: input.observedAt,
    target: { submittedOrigin: target.submittedOrigin, auditedOrigin: target.auditedOrigin },
    lighthouseVersion: input.lighthouseVersion,
    categories,
    lab,
    security,
    health,
    recommendations,
  };
}
