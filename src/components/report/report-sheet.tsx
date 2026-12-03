import type { AuditSnapshot, Metric } from '../../lib/contracts';
import { formatMs, formatObservedAt, formatUnitless, missingLabel } from './format';
import { CategoryStrip } from './category-strip';
import { RecommendationList } from './recommendation-list';
import styles from './report-sheet.module.css';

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
    <div className={styles.metricCell}>
      <span className={styles.metricLabel}>{label}</span>
      {metric.status === 'available' ? (
        <span className={styles.metricValue}>
          {format(metric.value)}
          {hint !== '' && <span className={styles.metricUnit}>{hint}</span>}
        </span>
      ) : (
        <>
          <span className={`${styles.metricValue} ${styles.metricUnavailable}`}>&mdash;</span>
          <span className={styles.metricReason}>{missingLabel(metric.reason)}</span>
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
    <div className={styles.securityEntry}>
      <span className={styles.metricLabel}>{label}</span>
      {check.status === 'unavailable' ? (
        <span className={styles.securityState}>{missingLabel(check.reason)}</span>
      ) : check.status === 'pass' ? (
        <span className={`${styles.securityState} ${styles.securityPass}`}>{passText}</span>
      ) : (
        <span className={`${styles.securityState} ${styles.securityAttention}`}>{attentionText}</span>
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
    <article className={styles.sheet} aria-label="Audit report">
      <header className={styles.meta}>
        {snapshot.source === 'demo' ? (
          <span className={styles.demoBadge}>Demo &middot; Sample data</span>
        ) : (
          <span className={styles.liveBadge}>Mobile &middot; Measured result</span>
        )}
        <p className={styles.metaLine}>
          <span className={styles.metaItem}>Measured {formatObservedAt(snapshot.observedAt)}</span>
          <span className={styles.metaItem}>Lighthouse {snapshot.lighthouseVersion}</span>
          <span className={styles.metaItem}>Mobile profile</span>
        </p>
      </header>

      <div className={styles.healthRow}>
        <div className={styles.healthScore}>
          {health.status === 'unavailable' ? (
            <>
              <span className={`${styles.healthNumber} ${styles.healthUnavailable}`}>&mdash;</span>
              <div className={styles.healthAside}>
                <span className={styles.healthBand}>Health score unavailable</span>
                <span className={styles.healthNote}>
                  {health.coveragePercent}% of the category weight was measured. At least two
                  categories and 60% coverage are needed for a score.
                </span>
              </div>
            </>
          ) : (
            <>
              <span className={styles.healthNumber}>
                {health.score}
                <span className={styles.healthOutOf} aria-hidden="true">
                  /100
                </span>
                <span className="sr-only"> out of 100</span>
              </span>
              <div className={styles.healthAside}>
                <span className={styles.healthBand}>{bandLabel(health.score)}</span>
                <span className={styles.healthNote}>
                  {health.status === 'partial'
                    ? `Partial score · ${health.coveragePercent}% coverage`
                    : 'Complete · all four categories measured'}
                </span>
              </div>
            </>
          )}
        </div>
        <p className={styles.healthCaption}>
          Weighted across the measured Lighthouse categories under the sitepulse-v1 formula.{' '}
          <a className={styles.methodLink} href="#method">
            How the score is calculated
          </a>
        </p>
      </div>

      <CategoryStrip categories={snapshot.categories} />

      <div className={styles.detailRow}>
        <section className={styles.detailBlock} aria-label="Lab diagnostics">
          <h3 className={styles.detailTitle}>Lab diagnostics</h3>
          <div className={styles.metricGrid}>
            <MetricCell label="LCP" hint="ms" metric={snapshot.lab.lcpMs} format={formatMs} />
            <MetricCell label="CLS" hint="" metric={snapshot.lab.cls} format={formatUnitless} />
            <MetricCell label="TBT" hint="ms" metric={snapshot.lab.tbtMs} format={formatMs} />
          </div>
          <p className={styles.detailNote}>
            Measured lab values from the mobile run. Field data and real-user metrics are outside
            this audit.
          </p>
        </section>

        <section className={styles.detailBlock} aria-label="Security signals">
          <h3 className={styles.detailTitle}>Security signals</h3>
          <div className={styles.securityGrid}>
            <SecurityEntry
              label="HTTPS"
              check={snapshot.security.https}
              passText="Pass"
              attentionText="Insecure requests detected"
            />
            <SecurityEntry
              label="Strong HSTS"
              check={snapshot.security.strongHsts}
              passText="Pass"
              attentionText="Not detected"
            />
          </div>
          <p className={styles.detailNote}>
            Passive signals read from the Lighthouse run. This is not a comprehensive security
            audit.
          </p>
        </section>
      </div>

      <section className={styles.recommendations} aria-label="Recommendations">
        <h3 className={styles.detailTitle}>
          Recommendations
          <span className={styles.detailMeta}>Ordered by priority, five at most</span>
        </h3>
        <RecommendationList recommendations={snapshot.recommendations} />
      </section>
    </article>
  );
}
