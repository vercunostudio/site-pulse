import { CATEGORY_ORDER } from '../../lib/audit';
import type { Category, Metric } from '../../lib/contracts';
import { missingLabel } from './format';

const CATEGORY_LABELS: Record<Category, string> = {
  performance: 'Performance',
  accessibility: 'Accessibility',
  seo: 'SEO',
  bestPractices: 'Best Practices',
};

type CategoryStripProps = {
  /** Display-rounded category metrics from the snapshot contract. */
  categories: Record<Category, Metric>;
};

/**
 * The four-category score strip that opens every report
 * (docs/DESIGN_DIRECTION.md: "Hasil memuat satu strip empat kategori").
 * Values print exactly as the contract provides them; an unavailable category
 * reads a dash plus its documented reason, never an estimate.
 */
export function CategoryStrip({ categories }: CategoryStripProps) {
  return (
    <ul className="report-category-strip" aria-label="Lighthouse category scores">
      {CATEGORY_ORDER.map((category) => {
        const metric = categories[category];
        const label = CATEGORY_LABELS[category];
        return metric.status === 'available' ? (
          <li key={category} className="report-category-cell">
            <span className="report-category-value">
              {metric.value}
              <span className="report-category-unit" aria-hidden="true">
                /100
              </span>
              <span className="sr-only"> out of 100</span>
            </span>
            <span className="report-category-name">{label}</span>
            <span className="report-category-reason" />
          </li>
        ) : (
          <li key={category} className="report-category-cell">
            <span className="report-category-value report-category-unavailable" aria-label="No score">
              &mdash;
            </span>
            <span className="report-category-name">{label}</span>
            <span className="report-category-reason">{missingLabel(metric.reason)}</span>
          </li>
        );
      })}
    </ul>
  );
}
