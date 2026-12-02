/**
 * Instrument application state, owned by WP01 (docs/IMPLEMENTATION_PLAN.md).
 *
 * Shared by the app shell and the decorative renderers: the ECG entry point
 * `src/components/instrument/ecg/EcgCanvas.tsx` (WP06B) receives
 * `{ state: InstrumentState; paused: boolean }`. State semantics and the
 * per-state decorative behaviour are specified in docs/DESIGN_DIRECTION.md.
 *
 * `running`, `success` and `error` override `input-focus`; refocusing or
 * editing after a result or error returns the state to idle/input-focus.
 */
export type InstrumentState = 'idle' | 'input-focus' | 'running' | 'success' | 'error';

/** All valid instrument states in lifecycle order. */
export const INSTRUMENT_STATES = [
  'idle',
  'input-focus',
  'running',
  'success',
  'error',
] as const satisfies readonly InstrumentState[];

/** Narrow arbitrary input (e.g. a decoded store payload) to `InstrumentState`. */
export function isInstrumentState(value: unknown): value is InstrumentState {
  return typeof value === 'string' && (INSTRUMENT_STATES as readonly string[]).includes(value);
}
