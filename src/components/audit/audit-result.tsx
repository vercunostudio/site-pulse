'use client';

import { useState, type RefObject } from 'react';
import type { AuditResponse, ShareOutcome } from '../../lib/contracts';
import { ConsultationAction } from '../report/consultation-action';
import { ReportSheet } from '../report/report-sheet';
import { buildShareUrl, shareExpiryCopy, shareUnavailableCopy } from './share-link';
import styles from './audit-result.module.css';

type AuditResultProps = {
  /** The validated API response for one audit run. */
  response: AuditResponse;
  /** Owner-configured consultation URL; absent keeps the CTA disabled. */
  consultationUrl?: string;
  onRunAnother: () => void;
  /** Attached to the section so the parent can move focus here. */
  focusRef: RefObject<HTMLElement | null>;
};

/**
 * The report field for a finished live audit (WP06D): the calm Ivory surface
 * from DESIGN_DIRECTION.md, rendering the validated snapshot through the
 * reusable report components. Recommendations lead; the consultation CTA and
 * "Run another audit" follow them. Every line comes from the response —
 * nothing is restated, estimated, or invented here.
 */
export function AuditResult({ response, consultationUrl, onRunAnother, focusRef }: AuditResultProps) {
  const { audit, cache, share } = response;
  const originsDiffer = audit.target.auditedOrigin !== audit.target.submittedOrigin;

  return (
    <section
      ref={focusRef}
      className={styles.section}
      id="audit-result"
      aria-label="Audit report result"
      tabIndex={-1}
    >
      <div className={styles.inner}>
        <header className={styles.intro}>
          <p className={styles.eyebrow}>Audit report</p>
          <h2 className={styles.title}>
            {originsDiffer
              ? <>The reading for the <em>audited origin</em>.</>
              : <>The reading for <em>{audit.target.submittedOrigin}</em>.</>}
          </h2>
          <p className={styles.statusLine} role="status">
            {audit.status === 'partial' ? 'Partial audit' : 'Complete audit'}
            <span className={styles.statusMeta}>
              {cache === 'hit' && 'Served from a recent measurement · '}
              Mobile profile · One page
            </span>
          </p>
          {originsDiffer && (
            <p className={styles.originLine}>
              Submitted {audit.target.submittedOrigin} — the audited destination is{' '}
              {audit.target.auditedOrigin}.
            </p>
          )}
        </header>

        <div className={styles.sheetWrap}>
          <ReportSheet snapshot={audit} />
        </div>

        {share.status !== 'not_requested' && <ShareBlock share={share} />}

        <div className={styles.actionArea}>
          <div className={styles.actions}>
            <ConsultationAction
              url={consultationUrl}
              className={`${styles.actionButton} ${styles.primary}`}
              disabledClassName={styles.disabled}
            />
            <button className={styles.actionButton} type="button" onClick={onRunAnother}>
              Run another audit
            </button>
            <a className={styles.methodLink} href="#method">
              How the score is calculated
            </a>
          </div>
          {!consultationUrl && (
            <p className={styles.disabledNote}>
              Consultation booking is not open in this build. The button switches on when the owner
              configures the consultation URL.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function ShareBlock({ share }: { share: Exclude<ShareOutcome, { status: 'not_requested' }> }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  if (share.status === 'unavailable') {
    return (
      <aside className={styles.shareBox} aria-label="Shareable link">
        <p className={styles.shareTitle}>
          Shareable link
          <span className={styles.shareBadge}>Unavailable</span>
        </p>
        <p className={styles.shareText}>{shareUnavailableCopy(share.reason)}</p>
        <p className={styles.shareText}>
          Running the same URL again with the option enabled can publish a link from the
          still-valid cache.
        </p>
      </aside>
    );
  }

  // `created`: the only state that shows a URL. `not_requested` never reaches
  // this branch (the parent renders nothing for it).
  const shareUrl = typeof window === 'undefined' ? null : buildShareUrl(share.path, window.location.origin);

  async function handleCopy() {
    if (!shareUrl) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
        await navigator.clipboard.writeText(shareUrl);
        setCopyState('copied');
      } else {
        setCopyState('failed');
      }
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <aside className={styles.shareBox} aria-label="Shareable link">
      <p className={styles.shareTitle}>Shareable link</p>
      {shareUrl ? (
        <>
          <div className={styles.shareRow}>
            <textarea
              className={styles.shareUrl}
              rows={2}
              aria-label="Shareable report URL"
              value={shareUrl}
              readOnly
              onFocus={(event) => event.currentTarget.select()}
            />
            <button className={styles.copyButton} type="button" onClick={handleCopy}>
              Copy link
            </button>
          </div>
          <p className={styles.shareText}>{shareExpiryCopy(share.expiresAt)}</p>
          <p className={styles.shareStatus} role="status">
            {copyState === 'copied' && 'Link copied to your clipboard.'}
            {copyState === 'failed' && 'Copy did not work — select the link text and copy it manually.'}
          </p>
        </>
      ) : (
        <p className={styles.shareText}>{shareExpiryCopy(share.expiresAt)}</p>
      )}
    </aside>
  );
}
