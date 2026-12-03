'use client';

import { useId, useRef, useState } from 'react';
import type { InstrumentState } from '../../lib/instrument/state';
import { checkUrl } from './validate-url';
import styles from './run-audit-form.module.css';

type RunAuditFormProps = {
  /** Report instrument state changes upward so the renderers share one signal. */
  onState: (state: InstrumentState) => void;
};

/**
 * Hero URL form (WP06D.1 scope). The live audit route does not exist at this
 * checkpoint (WP07), and `AUDITS_ENABLED` is `false` by default, so a valid
 * submission answers with the documented disabled behaviour instead of
 * fabricating progress or a result. No fake percentages, no fake scan.
 */
export function RunAuditForm({ onState }: RunAuditFormProps) {
  const urlId = useId();
  const statusId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function handleFocus() {
    setProblem(null);
    setNotice(null);
    onState('input-focus');
  }

  function handleBlur() {
    // running / success / error override focus; editing returns to focus.
    if (input.current !== document.activeElement) onState('idle');
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const check = checkUrl(value);
    if (!check.ok) {
      // Focus before setting the problem: handleFocus clears messages, and
      // running it first keeps the validation message visible instead of
      // erasing it in the same update batch.
      input.current?.focus();
      setProblem(check.reason);
      setNotice(null);
      onState('error');
      return;
    }

    // Documented unavailable behaviour until WP07 wires POST /api/audits.
    setProblem(null);
    setNotice('Live audits are offline in this build — nothing was sent. The audit engine connects in an upcoming integration.');
    onState('idle');
  }

  function handleInput(event: React.ChangeEvent<HTMLInputElement>) {
    setValue(event.target.value);
    if (problem !== null) {
      setProblem(null);
      onState('input-focus');
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <label className={styles.label} htmlFor={urlId}>
        Website URL
      </label>
      <div className={styles.row}>
        <input
          ref={input}
          id={urlId}
          className={styles.input}
          type="url"
          name="url"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="example.com"
          value={value}
          onChange={handleInput}
          onFocus={handleFocus}
          onBlur={handleBlur}
          aria-invalid={problem !== null}
          aria-describedby={problem !== null || notice !== null ? statusId : undefined}
        />
        <button className={styles.submit} type="submit">
          Run audit
        </button>
      </div>
      <p className={styles.hint} id={statusId} role="status">
        {problem !== null && (
          <span className={styles.problem}>{problem}</span>
        )}
        {problem === null && notice !== null && <span>{notice}</span>}
        {problem === null && notice === null && (
          <span>
            One public page, one mobile profile. When live audits are on, the URL you submit is
            sent to Google&apos;s PageSpeed service — avoid sensitive addresses.
          </span>
        )}
      </p>
    </form>
  );
}
