import { connection } from 'next/server';
import type { Metadata } from 'next';
import Link from 'next/link';

import { demoAudit } from '../../data/demo-audit';
import { SiteHeader } from '../../components/site/site-header';
import { SiteFooter } from '../../components/site/site-footer';
import { SectionConsultation } from '../../components/site/section-consultation';
import { liveAuditsEnabled } from '../../components/site/availability';
import { readConsultationUrl } from '../../lib/server/config';
import { ReportSheet } from '../../components/report/report-sheet';
import { formatObservedAt } from '../../components/report/format';
import { ReportMethodology } from '../../components/report/report-methodology';
import styles from './demo.module.css';

export const metadata: Metadata = {
  title: 'Demo report — SitePulse by VERCUNO',
  description:
    'A complete sample audit from the SitePulse demo fixture: scores, lab diagnostics, security signals and recommendations, labeled as sample data.',
};

/**
 * /demo (WP06D): the canonical demo fixture rendered through the same report
 * components as live results, per docs/API_CONTRACTS.md — a local fixture with
 * `source: 'demo'`, no audit endpoint call, and no share IDs. A route back to
 * the real form completes the flow; the consultation section appears only
 * when the owner configures `CONSULTATION_URL`.
 */
export default async function DemoPage() {
  await connection();
  const consultationUrl = readConsultationUrl(process.env);
  const liveAudits = liveAuditsEnabled();

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader
        liveAudits={liveAudits}
        links={[
          { href: '/', label: 'Home' },
          { href: '#method', label: 'Method' },
        ]}
      />
      <main id="main" tabIndex={-1}>
        <section className={styles.intro} id="top" aria-label="Demo report">
          <div className={styles.inner}>
            <p className={styles.badge}>Demo &middot; Sample data</p>
            <h1 className={styles.title}>
              The demo <em>report</em>.
            </h1>
            <p className={styles.lede}>
              Explore a complete mobile audit with sample data. The demo runs without calling
              the audit service or creating a share link.
            </p>
            <p className={styles.metaLine}>
              Sample origin {demoAudit.target.submittedOrigin} &middot; Measured{' '}
              {formatObservedAt(demoAudit.observedAt)} &middot; Lighthouse {demoAudit.lighthouseVersion}
            </p>
            <div className={styles.actions}>
              <Link className={styles.cta} href="/#top">
                Run your own audit
              </Link>
              <a className={styles.methodLink} href="#method">
                Methodology and limitations
              </a>
            </div>
          </div>
        </section>

        <section className={styles.reportField} aria-labelledby="demo-report-title">
          <div className={styles.reportInner}>
            <h2 id="demo-report-title" className="sr-only">Demo audit report</h2>
            <ReportSheet snapshot={demoAudit} />
          </div>
        </section>

        <ReportMethodology demo />
        <SectionConsultation consultationUrl={consultationUrl} />
      </main>
      <SiteFooter liveAudits={liveAudits} inDemo consultation={Boolean(consultationUrl)} />
    </>
  );
}
