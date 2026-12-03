import styles from './site-footer.module.css';

const SECTION_LINKS = [
  { href: '#dimensions', label: 'Dimensions' },
  { href: '#sample', label: 'Sample audit' },
  { href: '#how', label: 'How it works' },
  { href: '#method', label: 'Methodology' },
  { href: '#consultation', label: 'Consultation' },
] as const;

/**
 * Footer (WP06D.2). Only real destinations: section anchors and the page top.
 * No social links, no testimonials, no statistics — the honest instrument
 * status carries over from the header.
 */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <a className={styles.wordmark} href="#top" aria-label="SitePulse by VERCUNO — back to top">
            SITEPULSE <span className={styles.slash} aria-hidden="true">/</span> VERCUNO
          </a>
          <p className={styles.tagline}>
            A public single-page audit by VERCUNO. One page, one mobile profile, measured results.
          </p>
          <p className={styles.status}>
            <span className={styles.dot} aria-hidden="true" />
            LIVE AUDIT OFFLINE
          </p>
        </div>

        <nav className={styles.nav} aria-label="Footer">
          <p className={styles.navLabel}>Sections</p>
          <ul className={styles.navList}>
            {SECTION_LINKS.map((link) => (
              <li key={link.href}>
                <a className={styles.navLink} href={link.href}>
                  {link.label}
                </a>
              </li>
            ))}
            <li>
              <a className={styles.navLink} href="#top">
                Back to top
              </a>
            </li>
          </ul>
        </nav>
      </div>

      <div className={styles.legal}>
        <p className={styles.legalInner}>
          <span>&copy; 2026 VERCUNO</span>
          <span className={styles.legalMeta}>sitepulse-v1 &middot; mobile lab profile</span>
        </p>
      </div>
    </footer>
  );
}
