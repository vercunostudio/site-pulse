import { SectionHeading } from './section-heading';
import { Reveal } from './reveal';
import styles from './section-how.module.css';

const STEPS = [
  {
    title: 'Enter a public website URL',
    body: 'Paste the address of one public page. The form explains where the URL goes before you submit, and the public-target policy rejects private or non-public addresses.',
  },
  {
    title: 'SitePulse requests mobile Lighthouse measurements',
    body: 'One request runs a mobile-profile Lighthouse audit through Google PageSpeed Insights, covering performance, accessibility, SEO and best practices in a single pass.',
  },
  {
    title: 'Review measured results and prioritized recommendations',
    body: 'Read the health score, the four category scores, lab diagnostics and up to five recommendations ordered by priority. Everything shown was measured; anything unavailable says so.',
  },
] as const;

/**
 * Section 04 (WP06D.2): the actual diagnostic workflow, three steps on a
 * quiet vertical rail. No invented capabilities: this is exactly what the
 * product does today and what it will do once the live route integrates.
 */
export function SectionHow() {
  return (
    <section className={styles.section} id="how" aria-label="How it works">
      <div className={styles.inner}>
        <div className={styles.intro}>
          <SectionHeading
            index="04"
            label="How it works"
            title={
              <>
                One page, one run, <em>one reading</em>.
              </>
            }
            lede="The workflow is deliberately small: a single public page measured on a single mobile profile, reported without decoration."
          />

          <Reveal>
            <p className={styles.note}>
              Live runs connect in an upcoming integration. Until then the form answers honestly and
              the sample above shows the full report shape.
            </p>
          </Reveal>
        </div>

        <ol className={styles.rail}>
          {STEPS.map((step, index) => (
            <li key={step.title} className={styles.stepItem}>
              <Reveal delay={index * 80}>
                <div className={styles.step}>
                  <span className={styles.stepIndex} aria-hidden="true">
                    Step {String(index + 1).padStart(2, '0')}
                  </span>
                  <h3 className={styles.stepTitle}>{step.title}</h3>
                  <p className={styles.stepBody}>{step.body}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
