import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  FAILURE_COPY,
  fallbackFailureCopy,
  isKnownFailureCode,
  isRetryableCode,
  retryHint,
} from '../../src/components/audit/error-copy';
import type { UiFailureCode } from '../../src/components/audit/api-client';
import type { AuditErrorCode } from '../../src/lib/contracts';

/** Every documented API code, spelled out so a contract change fails loudly here. */
const DOCUMENTED_CODES: readonly AuditErrorCode[] = [
  'INVALID_REQUEST', 'INVALID_ORIGIN', 'BODY_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE',
  'TARGET_NOT_PUBLIC', 'TARGET_UNVERIFIABLE', 'FINAL_TARGET_REJECTED',
  'AUDIT_IN_PROGRESS', 'RATE_LIMITED', 'AUDITS_DISABLED', 'DEPENDENCY_UNAVAILABLE',
  'PSI_UNAVAILABLE', 'AUDIT_FAILED', 'UPSTREAM_TIMEOUT', 'INTERNAL_ERROR',
];

const CLIENT_CODE = 'NETWORK_UNAVAILABLE';

/** Documented codes plus the one client-only state, typed as the UI union. */
const ALL_CODES: readonly UiFailureCode[] = [...DOCUMENTED_CODES, CLIENT_CODE];

test('every documented API error code has user-facing copy', () => {
  for (const code of ALL_CODES) {
    const copy = FAILURE_COPY[code];
    assert.equal(typeof copy, 'string', `missing copy for ${code}`);
    assert.ok(copy.length >= 12, `copy for ${code} is too thin`);
    assert.ok(/[a-zA-Z]/.test(copy), `copy for ${code} is not readable text`);
  }
  assert.equal(Object.keys(FAILURE_COPY).length, DOCUMENTED_CODES.length + 1);
});

test('failure copy never exposes internal systems, credentials or jargon', () => {
  const forbidden = /\b(redis|upstash|hmac|token|secret|credential|api[ -]?key|header|eval|lease)\b/i;
  for (const [code, copy] of Object.entries(FAILURE_COPY) as Array<[UiFailureCode, string]>) {
    assert.ok(!forbidden.test(copy), `${code} copy leaks internal terms: ${copy}`);
  }
});

test('isKnownFailureCode accepts exactly the known codes', () => {
  for (const code of ALL_CODES) {
    assert.equal(isKnownFailureCode(code), true, code);
  }
  for (const value of ['NOT_A_CODE', '', 'rate_limited', 42, null, undefined, {}]) {
    assert.equal(isKnownFailureCode(value), false, String(value));
  }
});

test('fallbackFailureCopy mirrors the map', () => {
  assert.equal(fallbackFailureCopy('AUDITS_DISABLED'), FAILURE_COPY.AUDITS_DISABLED);
  assert.equal(fallbackFailureCopy('NETWORK_UNAVAILABLE'), FAILURE_COPY.NETWORK_UNAVAILABLE);
});

test('retryable codes are exactly the transient set', () => {
  const expected = [
    'AUDIT_IN_PROGRESS', 'RATE_LIMITED', 'UPSTREAM_TIMEOUT',
    'DEPENDENCY_UNAVAILABLE', 'PSI_UNAVAILABLE',
  ];
  for (const code of expected) assert.equal(isRetryableCode(code as AuditErrorCode), true, code);
  for (const code of ['AUDITS_DISABLED', 'INVALID_REQUEST', 'AUDIT_FAILED', 'NETWORK_UNAVAILABLE'] as const) {
    assert.equal(isRetryableCode(code), false, code);
  }
});

test('retryHint converts whole seconds into an honest come-back hint', () => {
  assert.equal(retryHint(undefined), null);
  assert.equal(retryHint(0), null);
  assert.equal(retryHint(-10), null);
  assert.match(retryHint(30)!, /about a minute/, 'sub-minute waits still round up to a minute');
  assert.match(retryHint(45)!, /about a minute/);
  assert.match(retryHint(90)!, /about 2 minutes/);
  assert.match(retryHint(125)!, /about 3 minutes/);
  for (const hint of [retryHint(45), retryHint(300)]) {
    assert.match(hint!, /does not retry automatically/);
  }
});
