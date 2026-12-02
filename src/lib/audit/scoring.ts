/**
 * sitepulse-v1 category weights and health scoring.
 *
 * Source of truth: docs/PRODUCT_SPEC.md ("Skor dan ketidaktersediaan").
 * Weights: Performance 35, Accessibility 25, SEO 20, Best Practices 20.
 * Category scores are displayed as round(raw × 100); the aggregate keeps the
 * original precision and rounds only the final health score.
 */
import type { Category, HealthScore, Metric } from '../contracts';

export const CATEGORY_WEIGHTS: Record<Category, number> = {
  performance: 35,
  accessibility: 25,
  seo: 20,
  bestPractices: 20,
};

export const CATEGORY_ORDER: readonly Category[] = [
  'performance',
  'accessibility',
  'seo',
  'bestPractices',
];

/** Health is computed only with at least two categories and ≥60% coverage. */
export const MIN_CATEGORIES_FOR_HEALTH = 2;
export const MIN_COVERAGE_PERCENT = 60;

export type WeightedCategory = { category: Category; raw: number; weight: number };

/**
 * Available categories with their raw [0, 1] measurement and weight. A raw 0
 * is a legitimate available measurement, never missing data.
 */
export function availableCategories(categories: Record<Category, Metric>): WeightedCategory[] {
  return CATEGORY_ORDER.flatMap((category) => {
    const metric = categories[category];
    return metric.status === 'available'
      ? [{ category, raw: metric.value, weight: CATEGORY_WEIGHTS[category] }]
      : [];
  });
}

/** Coverage: the summed weight of available categories, as a percent of 100. */
export function coveragePercentOf(available: WeightedCategory[]): number {
  return available.reduce((sum, entry) => sum + entry.weight, 0);
}

/** Display rounding for a single category: round(raw × 100). */
export function displayScore(raw: number): number {
  return Math.round(raw * 100);
}

export function computeHealth(categories: Record<Category, Metric>): HealthScore {
  const available = availableCategories(categories);
  const coveragePercent = coveragePercentOf(available);
  if (available.length < MIN_CATEGORIES_FOR_HEALTH || coveragePercent < MIN_COVERAGE_PERCENT) {
    return { status: 'unavailable', reason: 'insufficient_coverage', coveragePercent };
  }
  // Original precision is preserved until this single final rounding.
  const weighted = available.reduce((sum, entry) => sum + entry.raw * entry.weight, 0);
  const score = Math.round((100 * weighted) / coveragePercent);
  return {
    status: available.length === CATEGORY_ORDER.length ? 'complete' : 'partial',
    score,
    coveragePercent,
  };
}
