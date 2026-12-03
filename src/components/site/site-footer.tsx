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
export function SiteFooter({ liveAudits, inDemo = false }: { liveAudits: boolean; inDemo?: boolean }) {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <a className={styles.wordmark} href="#top" aria-label="SitePulse VERCUNO, back to top">
            SITEPULSE <span className={styles.slash} aria-hidden="true">/</span> VERCUNO
          </a>
          <p className={styles.tagline}>
            A public single-page audit by VERCUNO. One page, one mobile profile, measured results.
          </p>
          <p className={styles.status}>
            <span className={liveAudits ? styles.dotOnline : styles.dot} aria-hidden="true" />
            {liveAudits ? 'LIVE AUDITS ENABLED' : 'LIVE AUDIT OFFLINE'}
          </p>
        </div>

        <nav className={styles.nav} aria-label="Footer">
          <p className={styles.navLabel}>Sections</p>
          <ul className={styles.navList}>
            {SECTION_LINKS.map((link) => (
              <li key={link.href}>
                <a className={styles.navLink} href={inDemo && link.href !== '#method' && link.href !== '#consultation' ? '/' + link.href : link.href}>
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
