import { demoAudit } from '../../data/demo-audit';
import { ReportSheet } from '../report/report-sheet';
import { SectionHeading } from './section-heading';
import { Reveal } from './reveal';
import styles from './section-sample.module.css';

/**
 * Section 03 (WP06D.2): a product preview built on the existing deterministic
 * WP04 demo fixture. Every value on the sheet comes from `demoAudit` through
 * the reusable report components; nothing is scored or restated by hand. The
 * section switches to the calm Ivory report field from DESIGN_DIRECTION.md,
 * and the fixture labels itself as demo data on the sheet.
 */
export function SectionSample() {
  return (
    <section className={styles.section} id="sample" aria-label="Sample audit">
      <div className={styles.inner}>
        <SectionHeading
          index="03"
          label="Sample audit"
          tone="ivory"
          title={
            <>
              A report, before you <em>run</em> one.
            </>
          }
          lede="Explore a complete audit built from sample data. Live audits use the same report layout and scoring rules."
        />

        <Reveal className={styles.sheetWrap}>
          <ReportSheet snapshot={demoAudit} />
        </Reveal>

        <Reveal>
          <div className={styles.noteRow}>
            <p className={styles.note}>
              The sample uses fixed data. Opening it makes no request to Google PageSpeed Insights.
            </p>
            <a className={styles.methodLink} href="#method">
              How the score is calculated
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
