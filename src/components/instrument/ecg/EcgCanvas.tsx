'use client';

import { useEffect, useRef } from 'react';
import type { InstrumentState } from '../../../lib/instrument/state';
import { mountEcg } from './ecg-canvas';
import styles from './ecg.module.css';

type EcgCanvasProps = { state: InstrumentState; paused: boolean };

/** Place inside the positioned hero, below its content. The parent owns pause. */
export function EcgCanvas({ state, paused }: EcgCanvasProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof mountEcg>>(null);

  useEffect(() => {
    if (!canvas.current) return;

    const instance = mountEcg(canvas.current);
    renderer.current = instance;
    return () => {
      instance?.dispose();
      renderer.current = null;
    };
  }, []);

  useEffect(() => {
    renderer.current?.update(state, paused);
  }, [state, paused]);

  return (
    <div aria-hidden="true" className={styles.instrument}>
      <canvas ref={canvas} className={styles.trace} />
      <div className={styles.fallback} />
    </div>
  );
}
