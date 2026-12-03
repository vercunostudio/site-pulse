'use client';

import { useEffect, useState } from 'react';
import { EcgCanvas } from '../instrument/ecg/EcgCanvas';
import { AsciiDiagnostic } from '../instrument/ascii/AsciiDiagnostic';
import { RunAuditForm } from '../audit/run-audit-form';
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

/**
 * Hero for the landing page (WP06D.1). One client component owns the shared
 * instrument signal: `state` feeds both renderers, `paused` is one control
 * for both, per docs/DESIGN_DIRECTION.md (ECG · WP06B, Objek ASCII · WP06C).
 */
export function InstrumentHero() {
  const [state, setState] = useState<InstrumentState>('idle');
  const [paused, setPaused] = useState(false);
  const status = paused ? 'Resume animation' : 'Pause animation';

  return (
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
          <RunAuditForm onState={setState} />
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
  );
}
