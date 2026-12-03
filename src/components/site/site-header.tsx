import styles from './site-header.module.css';

/**
 * Compact fixed navigation (WP06D.1 scope). Only real destinations: the
 * wordmark anchors to the top of the page. The right label is an honest
 * instrument status — live audits are off by default (AUDITS_ENABLED=false)
 * and the demo route arrives in a later subphase, so neither is linked yet.
 */
export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a className={styles.wordmark} href="#top" aria-label="SitePulse by VERCUNO — back to top">
          SITEPULSE <span className={styles.slash} aria-hidden="true">/</span> VERCUNO
        </a>
        <p className={styles.status}>
          <span className={styles.dot} aria-hidden="true" />
          LIVE AUDIT OFFLINE
        </p>
      </div>
    </header>
  );
}
