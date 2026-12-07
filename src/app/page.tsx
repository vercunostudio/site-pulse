import { connection } from 'next/server';
import { SiteHeader } from '../components/site/site-header';
import { InstrumentHero } from '../components/site/instrument-hero';
import { SectionDimensions } from '../components/site/section-dimensions';
import { SectionSample } from '../components/site/section-sample';
import { SectionHow } from '../components/site/section-how';
import { SectionMethod } from '../components/site/section-method';
import { SectionConsultation } from '../components/site/section-consultation';
import { SiteFooter } from '../components/site/site-footer';
import { liveAuditsEnabled } from '../components/site/availability';
import { readConsultationUrl } from '../lib/server/config';

/**
 * Landing page (WP06D.2). The hero stays exactly as approved in V3; the
 * supporting sections continue the Digital Diagnostic Instrument identity.
 * `CONSULTATION_URL` is read on the server and forwarded to the consultation
 * section, which renders its documented disabled state when it is absent.
 *
 * The live-audit availability label is derived from the same server
 * configuration the audit route enforces (fail closed); it is a non-sensitive
 * boolean, evaluated at render time. Running an audit still goes through
 * POST /api/audits, which stays the runtime authority.
 */
export default async function Home() {
  await connection();
  const consultationUrl = readConsultationUrl(process.env);
  const liveAudits = liveAuditsEnabled();

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader liveAudits={liveAudits} />
      <main id="main" tabIndex={-1}>
        <InstrumentHero liveAudits={liveAudits} consultationUrl={consultationUrl} />
        <SectionDimensions />
        <SectionSample />
        <SectionHow />
        <SectionMethod />
        <SectionConsultation consultationUrl={consultationUrl} />
      </main>
      <SiteFooter liveAudits={liveAudits} consultation={Boolean(consultationUrl)} />
    </>
  );
}
