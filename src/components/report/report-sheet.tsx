import type { AuditSnapshot, Metric } from '../../lib/contracts';
import { formatMs, formatObservedAt, formatUnitless, missingLabel } from './format';
import { CategoryStrip } from './category-strip';
import { RecommendationList } from './recommendation-list';

type ReportSheetProps = {
  snapshot: AuditSnapshot;
};

type LabEntry = { label: string; hint: string; metric: Metric; format: (value: number) => string };

const BAND_LABELS = { low: 'Needs attention', mid: 'Room to improve', high: 'Strong' } as const;

/** Documented band thresholds from docs/PRODUCT_SPEC.md. */
function bandLabel(score: number): string {
  if (score < 50) return BAND_LABELS.low;
  if (score < 90) return BAND_LABELS.mid;
  return BAND_LABELS.high;
}

function MetricCell({ label, hint, metric, format }: LabEntry) {
  return (
    <div className="report-sheet-metricCell">
      <span className="report-sheet-metricLabel">{label}</span>
      {metric.status === 'available' ? (
        <span className="report-sheet-metricValue">
          {format(metric.value)}
          {hint !== '' && <span className="report-sheet-metricUnit">{hint}</span>}
        </span>
      ) : (
        <>
          <span className="report-sheet-metricValue report-sheet-metricUnavailable">&mdash;</span>
          <span className="report-sheet-metricReason">{missingLabel(metric.reason)}</span>
        </>
      )}
    </div>
  );
}

function SecurityEntry({
  label,
  check,
  passText,
  attentionText,
}: {
  label: string;
  check: AuditSnapshot['security']['https'];
  passText: string;
  attentionText: string;
}) {
  return (
    <div className="report-sheet-securityEntry">
      <span className="report-sheet-metricLabel">{label}</span>
      {check.status === 'unavailable' ? (
        <span className="report-sheet-securityState">{missingLabel(check.reason)}</span>
      ) : check.status === 'pass' ? (
        <span className="report-sheet-securityState report-sheet-securityPass">{passText}</span>
      ) : (
        <span className="report-sheet-securityState report-sheet-securityAttention">{attentionText}</span>
      )}
    </div>
  );
}

/**
 * The report body, rendered straight from an AuditSnapshot (WP06D scope).
 *
 * Reusable for the live report, the demo route and this landing sample: every
 * number comes from the snapshot, unavailable data prints its documented
 * reason, and the demo source labels itself on the sheet. Security checks are
 * shown as measured, with the standing note that passive signals are not a
 * security audit.
 */
export function ReportSheet({ snapshot }: ReportSheetProps) {
  const { health } = snapshot;

  return (
    <article className="report-sheet-sheet" aria-label="Audit report">
      <header className="report-sheet-meta">
        {snapshot.source === 'demo' ? (
          <span className="report-sheet-demoBadge">Demo &middot; Sample data</span>
        ) : (
          <span className="report-sheet-liveBadge">Mobile &middot; Measured result</span>
        )}
        <p className="report-sheet-metaLine">
          <span className="report-sheet-metaItem">Measured {formatObservedAt(snapshot.observedAt)}</span>
          <span className="report-sheet-metaItem">Lighthouse {snapshot.lighthouseVersion}</span>
          <span className="report-sheet-metaItem">Mobile profile</span>
        </p>
      </header>

      <div className="report-sheet-healthRow">
        <div className="report-sheet-healthScore">
          {health.status === 'unavailable' ? (
            <>
              <span className="report-sheet-healthNumber report-sheet-healthUnavailable">&mdash;</span>
              <div className="report-sheet-healthAside">
                <span className="report-sheet-healthBand">Health score unavailable</span>
                <span className="report-sheet-healthNote">
                  {health.coveragePercent}% of the category weight was measured. At least two
                  categories and 60% coverage are needed for a score.
                </span>
              </div>
            </>
          ) : (
            <>
              <span className="report-sheet-healthNumber">
                {health.score}
                <span className="report-sheet-healthOutOf" aria-hidden="true">
                  /100
                </span>
                <span className="sr-only"> out of 100</span>
              </span>
              <div className="report-sheet-healthAside">
                <span className="report-sheet-healthBand">{bandLabel(health.score)}</span>
                <span className="report-sheet-healthNote">
                  {health.status === 'partial'
                    ? `Partial score · ${health.coveragePercent}% coverage`
                    : 'Complete · all four categories measured'}
                </span>
              </div>
            </>
          )}
        </div>
        <p className="report-sheet-healthCaption">
          Weighted across the measured Lighthouse categories under the sitepulse-v1 formula.{' '}
          <a className="report-sheet-methodLink" href="#method">
            How the score is calculated
          </a>
        </p>
      </div>

      <CategoryStrip categories={snapshot.categories} />

      <div className="report-sheet-detailRow">
        <section className="report-sheet-detailBlock">
          <h3 className="report-sheet-detailTitle">Lab diagnostics</h3>
          <div className="report-sheet-metricGrid">
            <MetricCell label="LCP" hint="ms" metric={snapshot.lab.lcpMs} format={formatMs} />
            <MetricCell label="CLS" hint="" metric={snapshot.lab.cls} format={formatUnitless} />
            <MetricCell label="TBT" hint="ms" metric={snapshot.lab.tbtMs} format={formatMs} />
          </div>
          <p className="report-sheet-detailNote">
            Measured lab values from the mobile run. Field data and real-user metrics are outside
            this audit.
          </p>
        </section>

        <section className="report-sheet-detailBlock">
          <h3 className="report-sheet-detailTitle">Security signals</h3>
          <div className="report-sheet-securityGrid">
            <SecurityEntry
              label="HTTPS"
              check={snapshot.security.https}
              passText="Pass"
              attentionText="Needs attention"
            />
            <SecurityEntry
              label="Strong HSTS"
              check={snapshot.security.strongHsts}
              passText="Pass"
              attentionText="Needs attention"
            />
          </div>
          <p className="report-sheet-detailNote">
            These passive Lighthouse checks cover HTTPS, mixed content, and strong HSTS for this page.
          </p>
        </section>
      </div>

      <section className="report-sheet-recommendations">
        <h3 className="report-sheet-detailTitle">
          Recommendations
          <span className="report-sheet-detailMeta">Ordered by priority, five at most</span>
        </h3>
        <RecommendationList recommendations={snapshot.recommendations} />
      </section>
    </article>
  );
}
