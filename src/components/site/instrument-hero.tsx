'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { EcgCanvas } from '../instrument/ecg/EcgCanvas';
import { AsciiDiagnostic } from '../instrument/ascii/AsciiDiagnostic';
import { RunAuditForm } from '../audit/run-audit-form';
import { AuditResult } from '../audit/audit-result';
import { AuditFailure } from '../audit/audit-failure';
import { requestAuditWithDeadline } from '../audit/api-client';
import { INITIAL_AUDIT_FLOW, reduceAuditFlow } from '../audit/audit-flow';
import type { InstrumentState } from '../../lib/instrument/state';
import styles from './instrument-hero.module.css';

/** Iterates the final string only inside an aria-hidden layer; real text stays intact. */
function useDecodedText(final: string, durationMs = 520) {
  const [text, setText] = useState(final);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const glyphs = ' .,:;-=+*x#%@';
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const settled = Math.floor(progress * final.length);
      let next = final.slice(0, settled);
      for (let index = settled; index < final.length; index++) {
        next += final[index] === ' ' ? ' ' : glyphs[Math.floor(Math.random() * glyphs.length)];
      }
      setText(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [final, durationMs]);
  return text;
}

function DecodedLabel({ text, className }: { text: string; className?: string }) {
  const decoded = useDecodedText(text);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className={className}>{decoded}</span>
    </>
  );
}

export type InstrumentHeroProps = {
  /** Server-derived availability of the live audit route. */
  liveAudits: boolean;
  /** Owner-configured consultation URL; absent keeps the CTA disabled. */
  consultationUrl?: string;
};

/**
 * Hero for the landing page (WP06D.1). One client component owns the shared
 * instrument signal — `state` feeds both renderers, `paused` is one control
 * for both — and the audit run lifecycle: the form validates and submits, the
 * pure flow reducer owns transitions, and the outcome renders in the sections
 * that follow the hero (report on Ivory, live errors on the dark surface).
 */
export function InstrumentHero({ liveAudits, consultationUrl }: InstrumentHeroProps) {
  const [state, setState] = useState<InstrumentState>('idle');
  const [paused, setPaused] = useState(false);
  const [flow, dispatch] = useReducer(reduceAuditFlow, INITIAL_AUDIT_FLOW);
  const activeRun = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const failureRef = useRef<HTMLElement>(null);
  const status = paused ? 'Resume animation' : 'Pause animation';

  /**
   * Focus-driven state changes from the form: `running`, `success` and
   * `error` override focus (docs/DESIGN_DIRECTION.md); only refocusing or
   * editing — which report `input-focus` — hands control back.
   */
  const handleFormState = useCallback((next: InstrumentState) => {
    setState((current) => {
      if (current === 'running' || current === 'success' || current === 'error') {
        return next === 'input-focus' ? next : current;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    return () => activeRun.current?.abort();
  }, []);

  const submitAudit = useCallback((input: { url: string; share: boolean }) => {
    if (activeRun.current) return;
    const run = new AbortController();
    activeRun.current = run;
    dispatch({ type: 'submit' });
    setState('running');

    // The availability label describes the page render. The POST decides
    // whether this specific run can proceed.
    void requestAuditWithDeadline(input, fetch, run.signal).then((result) => {
      if (activeRun.current !== run || run.signal.aborted) return;
      if (result.ok) {
        dispatch({ type: 'succeed', response: result.body });
        setState('success');
      } else {
        dispatch({ type: 'fail', failure: result.failure });
        setState('error');
      }
    }).finally(() => {
      if (activeRun.current === run) activeRun.current = null;
    });
  }, []);

  /** "Run another audit": clear the outcome and hand focus back to the field. */
  const runAnother = useCallback(() => {
    dispatch({ type: 'reset' });
    if (inputRef.current) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      inputRef.current.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    } else {
      setState('idle');
    }
  }, []);

  // Completed runs land the user on their outcome: focus the section, then
  // scroll (native, reduced-motion aware; the fixed header is handled by
  // scroll-margin-top on the section).
  useEffect(() => {
    const node = flow.phase === 'result'
      ? resultRef.current
      : flow.phase === 'failed'
        ? failureRef.current
        : null;
    if (!node) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !inputRef.current?.form?.contains(focused)) return;
    node.focus({ preventScroll: true });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }, [flow.phase, flow.attempt]);

  return (
    <>
      <section className={styles.hero} id="top" aria-label="Website audit">
        <div className={styles.signal} data-hero-signal="">
          <div className={styles.glow}>
            <EcgCanvas state={state} paused={paused} />
          </div>
        </div>

        <div className={styles.inner}>
          <div className={styles.copy}>
            <p className={styles.eyebrow}>
              <DecodedLabel text="PUBLIC PAGE AUDIT · MOBILE" className={styles.eyebrowText} />
            </p>
            <h1 className={styles.headline}>
              Every website
              <br />
              has a <em className={styles.pulse}>pulse</em>.
              <br />
              Find yours.
            </h1>
            <p className={styles.lede}>
              Measure performance, accessibility, SEO, and best practices. Know what to fix first.
            </p>
            <RunAuditForm
              onState={handleFormState}
              onSubmit={submitAudit}
              running={flow.phase === 'running'}
              liveAudits={liveAudits}
              inputRef={inputRef}
            />
          </div>

          <div className={styles.object}>
            <div className={styles.panel}>
              <div className={styles.panelHead}>
                <DecodedLabel text="SURFACE SCAN" className={styles.panelLabel} />
              </div>
              <AsciiDiagnostic state={state} paused={paused} defaultMode="dither" />
              <div className={styles.panelFoot}>
                <button
                  type="button"
                  className={styles.pause}
                  aria-pressed={paused}
                  onClick={() => setPaused((value) => !value)}
                >
                  {status}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {flow.phase === 'result' && (
        <AuditResult
          response={flow.response}
          consultationUrl={consultationUrl}
          onRunAnother={runAnother}
          focusRef={resultRef}
        />
      )}
      {flow.phase === 'failed' && (
        <AuditFailure failure={flow.failure} onRunAnother={runAnother} focusRef={failureRef} />
      )}
    </>
  );
}
