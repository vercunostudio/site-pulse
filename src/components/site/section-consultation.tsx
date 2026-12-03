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
 * The CTA honors `CONSULTATION_URL` and its documented disabled behavior: the
 * URL is a server-side, owner-configured HTTPS address, and an empty or
 * non-HTTPS value keeps the button disabled with an honest explanation. No
 * testimonials, no statistics, no invented contact channels.
 */
export function SectionConsultation({ consultationUrl }: SectionConsultationProps) {
  const enabled = typeof consultationUrl === 'string' && consultationUrl.startsWith('https://');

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
            {enabled ? (
              <a
                className={styles.cta}
                href={consultationUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Book a VERCUNO consultation
              </a>
            ) : (
              <button className={`${styles.cta} ${styles.ctaDisabled}`} type="button" disabled>
                Book a VERCUNO consultation
              </button>
            )}
            <p className={styles.ctaNote} role="status">
              {enabled
                ? 'Opens the VERCUNO consultation page in a new tab.'
                : 'Consultation booking is not open in this build. The button switches on when the owner configures the consultation URL.'}
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
