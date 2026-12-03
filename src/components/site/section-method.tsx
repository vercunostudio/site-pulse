import { SectionHeading } from './section-heading';
import { Reveal } from './reveal';
import styles from './section-method.module.css';

/**
 * Section 05 (WP06D.2): methodology and transparency. Everything here is
 * documented behavior — sitepulse-v1 weights, missing-data rules, single-page
 * mobile scope — plus the standing honesty line about passive security
 * signals. Progressive disclosure keeps the detail available without
 * overwhelming the page.
 */
export function SectionMethod() {
  return (
    <section className={styles.section} id="method" aria-label="Methodology and transparency">
      <div className={styles.inner}>
        <div className={styles.intro}>
          <SectionHeading
            index="05"
            label="Methodology and transparency"
            title={
              <>
                Methodology, on <em>the record</em>.
              </>
            }
            lede="What is measured, how it is weighted, and what a single-page audit cannot tell you. The details stay one click away instead of one paragraph wall."
          />

          <Reveal>
            <aside className={styles.callout} aria-label="Security scope note">
              <p className={styles.calloutTitle}>Security here is a signal, not an audit.</p>
              <p className={styles.calloutBody}>
                The HTTPS and strong HSTS lines are passive signals read from the Lighthouse run.
                They are not a vulnerability scan, and they do not stand in for a security review.
              </p>
            </aside>
          </Reveal>
        </div>

        <Reveal className={styles.disclosureWrap}>
          <div className={styles.disclosures}>
            <details className={styles.disclosure}>
              <summary className={styles.summary}>
                <span className={styles.summaryLabel}>Scoring formula</span>
                <span className={styles.summaryMark} aria-hidden="true" />
              </summary>
              <div className={styles.disclosureBody}>
                <p>
                  The health score is a weighted average of the measured Lighthouse categories.
                  Category scores display as <code>round(raw &times; 100)</code>; the aggregate
                  keeps original precision and rounds once, at the end.
                </p>
                <code className={styles.formula}>
                  health = round( 100 &times; &Sigma;(raw &times; weight) / &Sigma;(weight) )
                </code>
                <dl className={styles.weights}>
                  <div>
                    <dt>Performance</dt>
                    <dd>35%</dd>
                  </div>
                  <div>
                    <dt>Accessibility</dt>
                    <dd>25%</dd>
                  </div>
                  <div>
                    <dt>SEO</dt>
                    <dd>20%</dd>
                  </div>
                  <div>
                    <dt>Best Practices</dt>
                    <dd>20%</dd>
                  </div>
                </dl>
                <p>
                  Result bands: 0 to 49 needs attention, 50 to 89 leaves room to improve, and 90 to
                  100 is strong. The band appears next to the score, never instead of it.
                </p>
              </div>
            </details>

            <details className={styles.disclosure}>
              <summary className={styles.summary}>
                <span className={styles.summaryLabel}>Missing and unavailable data</span>
                <span className={styles.summaryMark} aria-hidden="true" />
              </summary>
              <div className={styles.disclosureBody}>
                <p>
                  A category is either a finite measurement in the 0 to 1 range, or explicitly
                  unavailable with a documented reason. A raw score of 0 is a measurement, never
                  missing data.
                </p>
                <p>
                  Health needs at least two measured categories covering at least 60% of the total
                  weight. Below that threshold the report reads &ldquo;Health score
                  unavailable&rdquo; and shows the coverage. Partial results read &ldquo;Partial
                  score &middot; N% coverage&rdquo;.
                </p>
              </div>
            </details>

            <details className={styles.disclosure}>
              <summary className={styles.summary}>
                <span className={styles.summaryLabel}>Scope and limitations</span>
                <span className={styles.summaryMark} aria-hidden="true" />
              </summary>
              <div className={styles.disclosureBody}>
                <ul className={styles.limitList}>
                  <li>One public page, one mobile lab profile. No desktop profile in this release.</li>
                  <li>
                    Lab diagnostics only: Largest Contentful Paint, Cumulative Layout Shift and
                    Total Blocking Time. No field data, CrUX distributions or INP.
                  </li>
                  <li>No multi-page crawls, site inventories, accounts, or measurement history.</li>
                  <li>
                    Accessibility and SEO checks are automated and cover a limited portion of each
                    discipline.
                  </li>
                  <li>Security signals are passive. See the note beside this section.</li>
                  <li>
                    A report describes the page as measured at that moment. Websites change, and
                    cached readings are labeled with their measurement time.
                  </li>
                </ul>
              </div>
            </details>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
