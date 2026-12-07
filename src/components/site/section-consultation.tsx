import { ConsultationAction } from '../report/consultation-action';
import { SectionHeading } from './section-heading';
import { Reveal } from './reveal';
import styles from './section-consultation.module.css';

type SectionConsultationProps = {
  /** The owner-configured HTTPS consultation URL; absent means disabled. */
  consultationUrl?: string;
};

/**
 * Section 06 (WP06D.2): the restrained VERCUNO consultation block.
 *
 * The CTA honors `CONSULTATION_URL`. When the owner has not configured an
 * HTTPS consultation URL, the whole commercial section is hidden: no
 * solicitation copy, no disabled booking button. A configured URL renders the
 * section exactly as approved — the URL is a server-side, owner-configured
 * HTTPS address. No testimonials, no statistics, no invented contact channels.
 */
export function SectionConsultation({ consultationUrl }: SectionConsultationProps) {
  const enabled = typeof consultationUrl === 'string' && consultationUrl.startsWith('https://');
  if (!enabled) return null;

  return (
    <section className={styles.section} id="consultation" aria-label="Consultation">
      <div className={styles.inner}>
        <Reveal>
          <SectionHeading
            index="06"
            label="Vercuno consultation"
            title={
              <>
                From readings to <em>repairs</em>.
              </>
            }
            lede="A report is only useful if it turns into work. VERCUNO offers consultations on SitePulse results: walking the priorities with you and planning the fixes in order."
          />
        </Reveal>

        <Reveal delay={80}>
          <div className={styles.ctaRow}>
            <ConsultationAction
              url={consultationUrl}
              className={styles.cta}
              disabledClassName={styles.ctaDisabled}
            />
            <p className={styles.ctaNote} role="status">
              Opens the VERCUNO consultation page in a new tab.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
