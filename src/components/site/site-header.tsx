import styles from './site-header.module.css';

const NAV_LINKS = [
  { href: '#dimensions', label: 'Dimensions' },
  { href: '#sample', label: 'Sample' },
  { href: '#method', label: 'Method' },
] as const;

/**
 * Compact fixed navigation (WP06D.1 scope, nav links added in WP06D.2). Only
 * real destinations: the wordmark anchors to the top and the links jump to
 * sections that exist on this page. The right label is an honest instrument
 * status — live audits are off by default (AUDITS_ENABLED=false) and the demo
 * route arrives in a later subphase, so neither is linked yet.
 */
export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a className={styles.wordmark} href="#top" aria-label="SitePulse by VERCUNO — back to top">
          SITEPULSE <span className={styles.slash} aria-hidden="true">/</span> VERCUNO
        </a>
        <nav className={styles.nav} aria-label="Page sections">
          {NAV_LINKS.map((link) => (
            <a key={link.href} className={styles.navLink} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <p className={styles.status}>
          <span className={styles.dot} aria-hidden="true" />
          LIVE AUDIT OFFLINE
        </p>
      </div>
    </header>
  );
}
