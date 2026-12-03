import Link from 'next/link';

import styles from './site-header.module.css';

export type HeaderLink = { href: string; label: string };

const LANDING_LINKS: readonly HeaderLink[] = [
  { href: '#dimensions', label: 'Dimensions' },
  { href: '#sample', label: 'Sample' },
  { href: '#method', label: 'Method' },
];

type SiteHeaderProps = {
  /**
   * Server-derived availability of the live audit route (see availability.ts).
   * The label states the deployment's configuration at the time of rendering.
   */
  liveAudits: boolean;
  /** Section links; the demo route passes its own honest destinations. */
  links?: readonly HeaderLink[];
};

/**
 * Compact fixed navigation (WP06D scope). Only real destinations: the wordmark
 * anchors home and the links jump to sections that exist on the current page.
 * The availability label describes server configuration.
 */
export function SiteHeader({ liveAudits, links = LANDING_LINKS }: SiteHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link className={styles.wordmark} href="/" aria-label="SitePulse VERCUNO, home">
          SITEPULSE <span className={styles.slash} aria-hidden="true">/</span> VERCUNO
        </Link>
        <nav className={styles.nav} aria-label="Page sections">
          {links.map((link) => (
            <a key={link.href} className={styles.navLink} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <p className={styles.status}>
          <span className={liveAudits ? styles.dotOnline : styles.dot} aria-hidden="true" />
          {liveAudits ? 'LIVE AUDITS ENABLED' : 'LIVE AUDIT OFFLINE'}
        </p>
      </div>
    </header>
  );
}
