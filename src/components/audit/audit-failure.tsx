'use client';

import Link from 'next/link';
import type { RefObject } from 'react';
import type { AuditFailure } from './api-client';
import { isRetryableCode, retryHint } from './error-copy';
import styles from './audit-failure.module.css';

type AuditFailureProps = {
  /** What went wrong, with copy selected from SitePulse’s local catalog. */
  failure: AuditFailure;
  onRunAnother: () => void;
  /** Attached to the section so the parent can move focus here. */
  focusRef: RefObject<HTMLElement | null>;
};

/**
 * The live-error field (WP06D): an honest failure presentation on the dark
 * instrument surface. It shows only what the client actually knows — the
 * documented message, an optional come-back hint from `Retry-After`, and a
 * non-sensitive correlation ID — plus the separate demo route, per
 * docs/PRODUCT_SPEC.md. Nothing is retried automatically and no failure is
 * dressed up as a result.
 */
export function AuditFailure({ failure, onRunAnother, focusRef }: AuditFailureProps) {
  const hint = isRetryableCode(failure.code) ? retryHint(failure.retryAfterSeconds) : null;

  return (
    <section
      ref={focusRef}
      className={styles.section}
      id="audit-error"
      aria-label="Audit error"
      tabIndex={-1}
    >
      <div className={styles.inner}>
        <p className={styles.eyebrow}>Audit status</p>
        <h2 className={styles.title}>
          {failure.code === 'CLIENT_TIMEOUT'
            ? <>The audit response <em>timed out</em>.</>
            : <>The audit did not <em>complete</em>.</>}
        </h2>
        <p className={styles.message} role="alert">
          {failure.message}
        </p>
        {hint && <p className={styles.hint}>{hint}</p>}
        {failure.requestId && (
          <p className={styles.reference}>
            Reference {failure.requestId} — include it if you contact VERCUNO about this run.
          </p>
        )}
        <div className={styles.actions}>
          <button className={styles.retryButton} type="button" onClick={onRunAnother}>
            Run another audit
          </button>
          <Link className={styles.demoLink} href="/demo">
            View the demo report
          </Link>
        </div>
      </div>
    </section>
  );
}
