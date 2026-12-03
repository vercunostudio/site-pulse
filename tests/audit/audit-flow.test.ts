import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AuditResponse } from '../../src/lib/contracts';
import {
  INITIAL_AUDIT_FLOW,
  reduceAuditFlow,
} from '../../src/components/audit/audit-flow';
import type { AuditFailure } from '../../src/components/audit/api-client';
import { completeSnapshot } from '../store/helpers';

const response: AuditResponse = {
  audit: completeSnapshot() as AuditResponse['audit'],
  cache: 'miss',
  share: { status: 'not_requested' },
  ai: { status: 'not_requested' },
};

const failure: AuditFailure = { code: 'UPSTREAM_TIMEOUT', message: 'The audit took too long. Try again later.' };

test('submit moves idle to running and counts the attempt', () => {
  const next = reduceAuditFlow(INITIAL_AUDIT_FLOW, { type: 'submit' });
  assert.deepEqual(next, { phase: 'running', attempt: 1 });
});

test('a submit while running is a no-op: no duplicate run, no attempt bump', () => {
  const running = reduceAuditFlow({ phase: 'idle', attempt: 0 }, { type: 'submit' });
  const ignored = reduceAuditFlow(running, { type: 'submit' });
  assert.equal(ignored, running);
  assert.deepEqual(ignored, { phase: 'running', attempt: 1 });
});

test('a submit after a result starts a new run and bumps the attempt', () => {
  const running = reduceAuditFlow(INITIAL_AUDIT_FLOW, { type: 'submit' });
  const done = reduceAuditFlow(running, { type: 'succeed', response });
  assert.equal(done.phase, 'result');
  const again = reduceAuditFlow(done, { type: 'submit' });
  assert.deepEqual(again, { phase: 'running', attempt: 2 });
});

test('a submit after a failure starts a new run', () => {
  const running = reduceAuditFlow(INITIAL_AUDIT_FLOW, { type: 'submit' });
  const failed = reduceAuditFlow(running, { type: 'fail', failure });
  assert.equal(failed.phase, 'failed');
  const again = reduceAuditFlow(failed, { type: 'submit' });
  assert.deepEqual(again, { phase: 'running', attempt: 2 });
});

test('succeed and fail only apply while running; stray events change nothing', () => {
  for (const state of [INITIAL_AUDIT_FLOW, { phase: 'result', attempt: 1, response } as const]) {
    assert.equal(reduceAuditFlow(state, { type: 'succeed', response }), state);
    assert.equal(reduceAuditFlow(state, { type: 'fail', failure }), state);
  }
});

test('reset returns a result or failure to idle without losing the attempt count', () => {
  const running = reduceAuditFlow(INITIAL_AUDIT_FLOW, { type: 'submit' });
  const done = reduceAuditFlow(running, { type: 'succeed', response });
  const reset = reduceAuditFlow(done, { type: 'reset' });
  assert.deepEqual(reset, { phase: 'idle', attempt: 1 });

  const failed = reduceAuditFlow(running, { type: 'fail', failure });
  const resetAfterFailure = reduceAuditFlow(failed, { type: 'reset' });
  assert.deepEqual(resetAfterFailure, { phase: 'idle', attempt: 1 });
});

test('reset while idle is a no-op', () => {
  assert.equal(reduceAuditFlow(INITIAL_AUDIT_FLOW, { type: 'reset' }), INITIAL_AUDIT_FLOW);
});

test('the result state carries the full response for rendering', () => {
  const running = reduceAuditFlow(INITIAL_AUDIT_FLOW, { type: 'submit' });
  const done = reduceAuditFlow(running, { type: 'succeed', response });
  assert.ok(done.phase === 'result');
  assert.equal(done.response, response);
  assert.equal(done.response.audit.status, 'complete');
});
