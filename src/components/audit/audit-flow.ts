/**
 * Pure state machine for one audit run (docs/DESIGN_DIRECTION.md states).
 *
 * Phases: `idle` -> `running` -> `result` | `failed` -> (`idle` | `running` …).
 * The reducer is the single authority for transitions; the submit handler adds
 * an async re-entry guard on top so a double click can never fire two requests.
 * Nothing here touches the network, so the whole lifecycle is testable offline.
 */
import type { AuditResponse } from '../../lib/contracts';
import type { AuditFailure } from './api-client';

export type AuditPhase = 'idle' | 'running' | 'result' | 'failed';

export type AuditFlowState =
  | { phase: 'idle'; attempt: number }
  | { phase: 'running'; attempt: number }
  | { phase: 'result'; attempt: number; response: AuditResponse }
  | { phase: 'failed'; attempt: number; failure: AuditFailure };

export type AuditFlowEvent =
  | { type: 'submit' }
  | { type: 'succeed'; response: AuditResponse }
  | { type: 'fail'; failure: AuditFailure }
  | { type: 'reset' };

export const INITIAL_AUDIT_FLOW: AuditFlowState = { phase: 'idle', attempt: 0 };

export function reduceAuditFlow(state: AuditFlowState, event: AuditFlowEvent): AuditFlowState {
  switch (event.type) {
    case 'submit':
      // Duplicate submissions while a request is running change nothing; the
      // handler still guards the actual fetch. A new run may replace a result
      // or a failure, and bumps the attempt so effects can re-run.
      return state.phase === 'running' ? state : { phase: 'running', attempt: state.attempt + 1 };
    case 'succeed':
      return state.phase === 'running' ? { phase: 'result', attempt: state.attempt, response: event.response } : state;
    case 'fail':
      return state.phase === 'running' ? { phase: 'failed', attempt: state.attempt, failure: event.failure } : state;
    case 'reset':
      return state.phase === 'idle' ? state : { phase: 'idle', attempt: state.attempt };
  }
}
