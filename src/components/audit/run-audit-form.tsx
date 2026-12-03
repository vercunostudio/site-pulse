'use client';

import { useId, useState, type RefObject } from 'react';
import Link from 'next/link';
import type { InstrumentState } from '../../lib/instrument/state';
import { checkUrl } from './validate-url';
import styles from './run-audit-form.module.css';

type RunAuditFormProps = {
  /** Report instrument state changes upward so the renderers share one signal. */
  onState: (state: InstrumentState) => void;
  /** Parent owns the request lifecycle; the form only validates and submits. */
  onSubmit: (input: { url: string; share: boolean }) => void;
  /** True while a request is pending: submissions are blocked, not retried. */
  running: boolean;
  /** Server-derived availability of the live audit route. */
  liveAudits: boolean;
  /** Exposed so "Run another audit" can return focus to the field. */
  inputRef: RefObject<HTMLInputElement | null>;
};

/**
 * Hero URL form (WP06D.1). Validation is cosmetic input hygiene; the server
 * (WP02 policy + WP07 route) remains the trust boundary. Share is opt-in with
 * its public scope shown before the choice, per docs/PRODUCT_SPEC.md. While a
 * request runs, the form reports status without inventing progress.
 */
export function RunAuditForm({ onState, onSubmit, running, liveAudits, inputRef }: RunAuditFormProps) {
  const urlId = useId();
  const shareId = useId();
  const statusId = useId();
  const consentNoteId = useId();
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [share, setShare] = useState(false);

  function handleFocus() {
    if (running) return; // running / success / error override focus.
    setProblem(null);
    onState('input-focus');
  }

  function handleBlur() {
    // Focus edits never demote a running, successful or failed run.
    if (!running && inputRef.current !== document.activeElement) onState('idle');
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (running) return;
    const check = checkUrl(value);
    if (!check.ok) {
      // Focus before setting the problem: handleFocus clears messages, and
      // running it first keeps the validation message visible instead of
      // erasing it in the same update batch.
      inputRef.current?.focus();
      setProblem(check.reason);
      onState('error');
      return;
    }

    setProblem(null);
    onSubmit({ url: check.value, share });
    setShare(false);
  }

  function handleInput(event: React.ChangeEvent<HTMLInputElement>) {
    setValue(event.target.value);
    if (problem !== null) setProblem(null);
    if (!running) onState('input-focus');
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <label className={styles.label} htmlFor={urlId}>
        Website URL
      </label>
      <div className={styles.row}>
        <input
          ref={inputRef}
          id={urlId}
          className={styles.input}
          type="url"
          readOnly={running}
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="example.com"
          value={value}
          onChange={handleInput}
          onFocus={handleFocus}
          onBlur={handleBlur}
          aria-invalid={problem !== null}
          aria-describedby={statusId}
        />
        <button className={styles.submit} type="submit" aria-disabled={running}>
          {running ? 'Measuring…' : 'Run audit'}
        </button>
      </div>

      <div className={styles.consent}>
        <div className={styles.consentRow}>
          <input
            id={shareId}
            className={styles.checkbox}
            type="checkbox"
            checked={share}
            aria-describedby={consentNoteId}
            onChange={(event) => setShare(event.target.checked)}
            disabled={running}
          />
          <label className={styles.consentLabel} htmlFor={shareId}>
            Create a shareable link
          </label>
        </div>
        <p className={styles.consentNote} id={consentNoteId}>
          Anyone with the link can open this report for seven days. The page path is not included
          in the shared report.
        </p>
      </div>

      <p className={styles.hint} id={statusId} role="status">
        {problem !== null && <span className={styles.problem}>{problem}</span>}
        {problem === null && running && (
          <span>
            Measuring on a mobile profile. The report can take about two minutes.
          </span>
        )}
        {problem === null && !running && !liveAudits && (
          <span>
            Live audits are currently offline. The{' '}
            <Link className={styles.hintLink} href="/demo">
              demo report
            </Link>{' '}
            opens without any provider call.
          </span>
        )}
        {problem === null && !running && liveAudits && (
          <span>
            One public page, one mobile profile. The URL you submit is sent to the
            Google PageSpeed service — avoid sensitive addresses.
          </span>
        )}
      </p>
    </form>
  );
}
