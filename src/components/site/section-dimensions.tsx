import { CATEGORY_WEIGHTS } from '../../lib/audit';
import type { Category } from '../../lib/contracts';
import { SectionHeading } from './section-heading';
import { Reveal } from './reveal';
import styles from './section-dimensions.module.css';

const DIMENSIONS: Array<{
  category: Category;
  name: string;
  summary: string;
  detail: string;
}> = [
  {
    category: 'performance',
    name: 'Performance',
    summary:
      'How fast the page loads and settles for a mobile visitor: rendering, main-thread work and layout stability, measured as lab data.',
    detail:
      'Largest Contentful Paint, Cumulative Layout Shift and Total Blocking Time are reported alongside the score.',
  },
  {
    category: 'accessibility',
    name: 'Accessibility',
    summary:
      'Whether assistive technology can read and operate the page: names, roles, contrast and document structure.',
    detail:
      'Automated checks cover a portion of what a full accessibility audit reviews. The score says what ran, not what passes in every scenario.',
  },
  {
    category: 'seo',
    name: 'SEO',
    summary:
      'The indexing signals search engines read from the page: title, meta description, link practice and crawlability.',
    detail:
      'Automated checks cover a portion of what search visibility depends on. Structured data and content quality sit outside this audit.',
  },
  {
    category: 'bestPractices',
    name: 'Best Practices',
    summary:
      'Web platform health: HTTPS delivery, browser console errors and deprecated APIs on the audited page.',
    detail:
      'Passive signals only, reported separately from any security claim. The methodology section states exactly what they are.',
  },
];

/**
 * Section 02 (WP06D.2): the four diagnostic dimensions as an editorial
 * ledger. Weights are the documented sitepulse-v1 values, so nothing here is
 * invented; rows vary in rhythm and type scale instead of repeating as cards.
 */
export function SectionDimensions() {
  return (
    <section className={styles.section} id="dimensions" aria-label="Diagnostic dimensions">
      <div className={styles.inner}>
        <SectionHeading
          index="02"
          label="Diagnostic dimensions"
          title={
            <>
              Four dimensions, <em>one reading</em>.
            </>
          }
          lede="A SitePulse audit reads one public page on a mobile profile and scores it across the four Lighthouse categories. Each category carries a documented weight in the health score."
        />

        <ul className={styles.ledger}>
          {DIMENSIONS.map((dimension, index) => (
            <li key={dimension.category} className={styles.rowItem}>
              <Reveal>
                <div className={styles.row}>
                  <div className={styles.idBlock}>
                    <span className={styles.rowIndex} aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <h3 className={styles.rowName}>{dimension.name}</h3>
                  </div>
                  <div className={styles.copyBlock}>
                    <p className={styles.summary}>{dimension.summary}</p>
                    <p className={styles.detail}>{dimension.detail}</p>
                  </div>
                  <div className={styles.weightBlock}>
                    <span className={styles.weightValue}>
                      {CATEGORY_WEIGHTS[dimension.category]}
                      <span className={styles.weightUnit}>%</span>
                    </span>
                    <span className={styles.weightLabel}>
                      share of the health score
                    </span>
                    <svg
                      className={styles.weightBar}
                      aria-hidden="true"
                      viewBox="0 0 100 2"
                      preserveAspectRatio="none"
                    >
                      <rect width={CATEGORY_WEIGHTS[dimension.category]} height={2} />
                    </svg>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>

        <Reveal>
          <p className={styles.footnote}>
            Weights belong to the documented sitepulse-v1 formula. A report never estimates a
            missing number; it marks the category unavailable and explains why.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
