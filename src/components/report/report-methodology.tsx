import { CATEGORY_WEIGHTS, MIN_CATEGORIES_FOR_HEALTH, MIN_COVERAGE_PERCENT } from '../../lib/audit/scoring';

export function ReportMethodology({ demo = false }: { demo?: boolean }) {
  return (
    <section className="report-method-section" id="method" aria-label="Methodology and limitations">
      <div className="report-method-inner">
        <div className="report-method-intro">
          <h2 className="report-method-title">
            Methodology, on <em>the record</em>.
          </h2>
          <p className="report-method-lede">
            How the score is computed and what a single-page audit can tell you.
          </p>
          <aside className="report-method-callout" aria-label="Security scope note">
            <p className="report-method-calloutTitle">Security here is a signal, not an audit.</p>
            <p className="report-method-calloutBody">
              The HTTPS and strong HSTS lines are passive signals read from the Lighthouse run.
              They are not a vulnerability scan, and they do not stand in for a security review.
            </p>
          </aside>
        </div>

        <div className="report-method-disclosures">
          {demo && (
            <details className="report-method-disclosure">
              <summary className="report-method-summary">
                <span className="report-method-summaryLabel">About this sample</span>
                <span className="report-method-summaryMark" aria-hidden="true" />
              </summary>
              <div className="report-method-disclosureBody">
                <p>
                  This report is generated from <code>demo-audit</code>, a fixed fixture in the
                  repository, by the same deterministic pipeline that scores live audits. It carries
                  the <code>Demo &middot; Sample data</code> label everywhere it appears, and it
                  never creates share links.
                </p>
              </div>
            </details>
          )}

          <details className="report-method-disclosure">
            <summary className="report-method-summary">
              <span className="report-method-summaryLabel">Scoring formula</span>
              <span className="report-method-summaryMark" aria-hidden="true" />
            </summary>
            <div className="report-method-disclosureBody">
              <p>
                The health score is a weighted average of the measured Lighthouse categories.
                Category scores display as <code>round(raw &times; 100)</code>; the aggregate
                keeps original precision and rounds once, at the end.
              </p>
              <code className="report-method-formula">
                health = round( 100 &times; &Sigma;(raw &times; weight) / &Sigma;(weight) )
              </code>
              <dl className="report-method-weights">
                <div>
                  <dt>Performance</dt>
                  <dd>{CATEGORY_WEIGHTS.performance}%</dd>
                </div>
                <div>
                  <dt>Accessibility</dt>
                  <dd>{CATEGORY_WEIGHTS.accessibility}%</dd>
                </div>
                <div>
                  <dt>SEO</dt>
                  <dd>{CATEGORY_WEIGHTS.seo}%</dd>
                </div>
                <div>
                  <dt>Best Practices</dt>
                  <dd>{CATEGORY_WEIGHTS.bestPractices}%</dd>
                </div>
              </dl>
              <p>
                Result bands: 0 to 49 needs attention, 50 to 89 leaves room to improve, and 90 to
                100 is strong. The band appears next to the score, never instead of it.
              </p>
            </div>
          </details>

          <details className="report-method-disclosure">
            <summary className="report-method-summary">
              <span className="report-method-summaryLabel">Missing and unavailable data</span>
              <span className="report-method-summaryMark" aria-hidden="true" />
            </summary>
            <div className="report-method-disclosureBody">
              <p>
                A category is either a finite measurement in the 0 to 1 range, or explicitly
                unavailable with a documented reason. A raw score of 0 is a measurement, never
                missing data.
              </p>
              <p>
                Health needs at least {MIN_CATEGORIES_FOR_HEALTH} measured categories covering at least
                {' '}{MIN_COVERAGE_PERCENT}% of the total
                weight. Below that threshold the report reads &ldquo;Health score
                unavailable&rdquo; and shows the coverage. Partial results read &ldquo;Partial
                score &middot; N% coverage&rdquo;.
              </p>
            </div>
          </details>

          <details className="report-method-disclosure">
            <summary className="report-method-summary">
              <span className="report-method-summaryLabel">Scope and limitations</span>
              <span className="report-method-summaryMark" aria-hidden="true" />
            </summary>
            <div className="report-method-disclosureBody">
              <ul className="report-method-limitList">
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
      </div>
    </section>
  );
}
