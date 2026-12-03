'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { InstrumentState } from '../../../lib/instrument/state';
import { mountAscii } from './ascii-canvas';
import { staticImages } from './ascii-display';
import type { DisplayMode } from './ascii-model';
import styles from './ascii.module.css';

type AsciiDiagnosticProps = { paused: boolean; state?: InstrumentState; defaultMode?: DisplayMode };
const modes = { ascii: 'ASCII', dither: 'Dither' } as const;

/** The host coordinates state and pause with the ECG. The display mode is local. */
export function AsciiDiagnostic({ paused, state = 'idle', defaultMode = 'ascii' }: AsciiDiagnosticProps) {
  const [mode, setMode] = useState<DisplayMode>(defaultMode);
  const group = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof mountAscii>>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const instance = mountAscii(canvas.current);
    renderer.current = instance;
    return () => {
      instance?.dispose();
      renderer.current = null;
    };
  }, []);

  useEffect(() => {
    renderer.current?.update(state, mode, paused);
  }, [state, mode, paused]);

  return (
    <div className={styles.instrument}>
      <div className={styles.stage} aria-hidden="true">
        <canvas ref={canvas} className={styles.canvas} />
        <pre className={styles.fallback}>{staticImages[mode]}</pre>
      </div>
      <fieldset className={styles.modes}>
        <legend className={styles.legend}>Display mode</legend>
        {(['ascii', 'dither'] as const).map((value) => (
          <label key={value} className={styles.mode}>
            <input type="radio" name={group} value={value} checked={mode === value} onChange={() => setMode(value)} />
            <span>{modes[value]}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
