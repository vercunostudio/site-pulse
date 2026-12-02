import 'server-only';

import type { AuditSnapshot, Metric, MissingReason, SecurityCheck, SignalId } from '../../contracts';
import { PsiError } from './errors';

const SIGNAL_IDS = [
  'largest-contentful-paint',
  'total-blocking-time',
  'cumulative-layout-shift',
  'image-alt',
  'color-contrast',
  'document-title',
  'meta-description',
] as const satisfies readonly SignalId[];

type LighthouseSignalId = (typeof SIGNAL_IDS)[number];

export type NormalizedPsiAudit = Pick<
  AuditSnapshot, 'source' | 'strategy' | 'status' | 'observedAt' | 'target' | 'lighthouseVersion' | 'lab' | 'security'
> & {
  source: 'psi';
  // WP04 uses the full precision for weighting and rounds the public scores.
  rawCategories: AuditSnapshot['categories'];
  signals: Partial<Record<LighthouseSignalId, number>>;
};

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
  return value as Record<string, unknown>;
}

function entry(map: unknown, id: string): unknown {
  if (map === undefined) return undefined;
  const data = record(map);
  return data ? data[id] : null;
}

function unavailable(reason: MissingReason) {
  return { status: 'unavailable', reason } as const;
}

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function normalizeCategory(value: unknown): Metric {
  if (value === undefined) return unavailable('not_reported');
  const category = record(value);
  if (!category) return unavailable('invalid_data');
  if (category.score === undefined || category.score === null) return unavailable('not_reported');
  return isScore(category.score)
    ? { status: 'available', value: category.score }
    : unavailable('invalid_data');
}

function normalizeLab(value: unknown, unit: 'millisecond' | 'unitless'): Metric {
  if (value === undefined) return unavailable('not_reported');
  const audit = record(value);
  if (!audit) return unavailable('invalid_data');
  const { scoreDisplayMode, numericUnit, numericValue } = audit;
  if (scoreDisplayMode === 'notApplicable') return unavailable('not_applicable');
  if (scoreDisplayMode !== undefined && scoreDisplayMode !== 'numeric') return unavailable('invalid_data');
  if (numericValue === undefined) return unavailable('not_reported');
  return typeof numericValue === 'number' && Number.isFinite(numericValue) && numericValue >= 0
    && numericUnit === unit
    ? { status: 'available', value: numericValue }
    : unavailable('invalid_data');
}

function normalizeSecurity(value: unknown, allowInformative: boolean): SecurityCheck {
  if (value === undefined) return unavailable('not_reported');
  const audit = record(value);
  if (!audit) return unavailable('invalid_data');
  const { scoreDisplayMode, score } = audit;
  if (scoreDisplayMode === 'notApplicable') return unavailable('not_applicable');
  if (scoreDisplayMode !== 'binary' && !(allowInformative && scoreDisplayMode === 'informative')) {
    return unavailable('invalid_data');
  }
  if (score === 1) return { status: 'pass' };
  if (score === 0) return { status: 'needs_attention' };
  return unavailable('invalid_data');
}

function normalizeTimestamp(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match) return;

  const date = new Date(match[1]);
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds) || !Number.isFinite(date.getTime())
    || date.toISOString().slice(0, 10) !== match[1]) return;
  return new Date(milliseconds).toISOString();
}

export function parsePsiPayload(payload: unknown) {
  const root = record(payload);
  const lighthouse = record(root?.lighthouseResult);
  if (!lighthouse || root?.error !== undefined) throw new PsiError('invalid_response');
  if (lighthouse.runtimeError !== undefined) throw new PsiError('lighthouse_runtime_error');

  const observedAt = normalizeTimestamp(lighthouse.fetchTime)
    ?? normalizeTimestamp(root?.analysisUTCTimestamp);
  const lighthouseVersion = lighthouse.lighthouseVersion;
  if (!observedAt || typeof lighthouseVersion !== 'string' || lighthouseVersion.length > 64
    || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(lighthouseVersion)) {
    throw new PsiError('invalid_response');
  }

  const categories = lighthouse.categories;
  const rawCategories = {
    performance: normalizeCategory(entry(categories, 'performance')),
    accessibility: normalizeCategory(entry(categories, 'accessibility')),
    seo: normalizeCategory(entry(categories, 'seo')),
    bestPractices: normalizeCategory(entry(categories, 'best-practices')),
  };
  const availableCount = Object.values(rawCategories).filter((metric) => metric.status === 'available').length;
  if (availableCount === 0) throw new PsiError('invalid_response');

  return {
    lighthouse,
    observedAt,
    lighthouseVersion,
    rawCategories,
    complete: availableCount === 4,
  };
}

export function normalizePsiAudit(
  parsed: ReturnType<typeof parsePsiPayload>,
  target: NormalizedPsiAudit['target'],
): NormalizedPsiAudit {
  const { lighthouse, observedAt, lighthouseVersion, rawCategories, complete } = parsed;
  const { audits } = lighthouse;

  const signals: NormalizedPsiAudit['signals'] = {};
  for (const id of SIGNAL_IDS) {
    const audit = record(entry(audits, id));
    if ((audit?.scoreDisplayMode === 'binary' || audit?.scoreDisplayMode === 'numeric')
      && isScore(audit.score)) {
      signals[id] = audit.score;
    }
  }

  return {
    source: 'psi',
    strategy: 'mobile',
    status: complete ? 'complete' : 'partial',
    observedAt,
    target,
    lighthouseVersion,
    rawCategories,
    lab: {
      lcpMs: normalizeLab(entry(audits, 'largest-contentful-paint'), 'millisecond'),
      cls: normalizeLab(entry(audits, 'cumulative-layout-shift'), 'unitless'),
      tbtMs: normalizeLab(entry(audits, 'total-blocking-time'), 'millisecond'),
    },
    security: {
      https: normalizeSecurity(entry(audits, 'is-on-https'), false),
      strongHsts: target.auditedOrigin.startsWith('https:')
        ? normalizeSecurity(entry(audits, 'has-hsts'), true)
        : unavailable('not_applicable'),
    },
    signals,
  };
}
