/**
 * Deterministic display formatting for report values.
 *
 * Pure string surgery and fixed locales only: no locale-dependent runtime
 * behaviour, so server and client renders always agree. These helpers format
 * values that the scoring engine has already produced; they never invent or
 * estimate a number.
 */
import type { Metric, MissingReason } from '../../lib/contracts';

/** Groups the integer part with commas: 2611 -> "2,611". */
export function formatGrouped(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded).toString();
  let grouped = '';
  for (let index = 0; index < digits.length; index++) {
    if (index > 0 && (digits.length - index) % 3 === 0) grouped += ',';
    grouped += digits[index];
  }
  return sign + grouped;
}

/** Lab durations in milliseconds: 2610.5 -> "2,611". */
export function formatMs(value: number): string {
  return formatGrouped(value);
}

/** Unitless lab values such as CLS, shown with two decimals: 0.04 -> "0.04". */
export function formatUnitless(value: number): string {
  return value.toFixed(2);
}

/** Human wording for a documented missing-data reason (docs/API_CONTRACTS.md). */
export function missingLabel(reason: MissingReason): string {
  switch (reason) {
    case 'not_reported':
      return 'Not reported in this run';
    case 'invalid_data':
      return 'Measurement was invalid';
    case 'not_applicable':
      return 'Not applicable to this page';
  }
}

/** Renders a metric value or `null` when the metric is unavailable. */
export function availableValue(metric: Metric): number | null {
  return metric.status === 'available' ? metric.value : null;
}

/**
 * Formats the fixture timestamp as a fixed UTC string: the ISO instant is
 * sliced, never re-parsed through a timezone, so the label is stable.
 * `2026-01-15T08:00:00.000Z` -> `2026-01-15 08:00 UTC`.
 */
export function formatObservedAt(iso: string): string {
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 16);
  if (date.length !== 10 || time.length !== 5) return iso;
  return `${date} ${time} UTC`;
}
