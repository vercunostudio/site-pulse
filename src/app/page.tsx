import { SiteHeader } from '../components/site/site-header';
import { InstrumentHero } from '../components/site/instrument-hero';
import { SectionDimensions } from '../components/site/section-dimensions';
import { SectionSample } from '../components/site/section-sample';
import { SectionHow } from '../components/site/section-how';
import { SectionMethod } from '../components/site/section-method';
import { SectionConsultation } from '../components/site/section-consultation';
import { SiteFooter } from '../components/site/site-footer';

/**
 * Landing page (WP06D.2). The hero stays exactly as approved in V3; the
 * supporting sections continue the Digital Diagnostic Instrument identity.
 * `CONSULTATION_URL` is read on the server and forwarded to the consultation
 * section, which renders its documented disabled state when it is absent.
 */
export default function Home() {
  const consultationUrl = process.env.CONSULTATION_URL;

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <InstrumentHero />
        <SectionDimensions />
        <SectionSample />
        <SectionHow />
        <SectionMethod />
        <SectionConsultation consultationUrl={consultationUrl} />
      </main>
      <SiteFooter />
    </>
  );
}
