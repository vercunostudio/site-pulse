/**
 * User-facing copy for audit failures, keyed by the documented API codes
 * (docs/API_CONTRACTS.md) plus client-only failures. This is the
 * local wording used for every failure. Response message text is ignored.
 *
 * Copy rules: honest about what happened, no invented detail, no internal
 * systems or credentials by name, and always a next step the user can take.
 */
import type { UiFailureCode } from './api-client';

export const FAILURE_COPY: Record<UiFailureCode, string> = {
  INVALID_REQUEST: 'Enter a valid public page URL and try again.',
  INVALID_ORIGIN: 'This request must come from SitePulse.',
  BODY_TOO_LARGE: 'The audit request exceeds 4 KiB.',
  UNSUPPORTED_MEDIA_TYPE: 'Send the audit request as JSON.',
  TARGET_NOT_PUBLIC: 'Enter a public website URL.',
  TARGET_UNVERIFIABLE: 'SitePulse could not verify that this website is public.',
  FINAL_TARGET_REJECTED: 'The audited destination could not be verified as public.',
  AUDIT_IN_PROGRESS: 'An audit for this page is already running.',
  RATE_LIMITED: 'The audit limit has been reached. Try again later.',
  AUDITS_DISABLED: 'Live audits are currently disabled.',
  DEPENDENCY_UNAVAILABLE: 'The audit service is temporarily unavailable. Try again later.',
  PSI_UNAVAILABLE: 'PageSpeed Insights is temporarily unavailable. Try again later.',
  AUDIT_FAILED: 'PageSpeed Insights could not produce a usable audit.',
  UPSTREAM_TIMEOUT: 'The audit took too long. Try again later.',
  INTERNAL_ERROR: 'Something went wrong while processing the audit.',
  NETWORK_UNAVAILABLE: 'SitePulse could not reach the audit service. Check your connection and try again.',
  CLIENT_TIMEOUT: 'SitePulse stopped waiting for the audit result. Check your connection, then try again. The previous audit may still be running.',
};

/** Guard for codes read from a response body: unknown strings fall back. */
export function isKnownFailureCode(value: unknown): value is UiFailureCode {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FAILURE_COPY, value);
}

/** Copy for a code that is guaranteed known (compile-time keyed). */
export function fallbackFailureCopy(code: UiFailureCode): string {
  return FAILURE_COPY[code];
}

/** Codes whose copy should be followed by a come-back-later hint. */
const RETRYABLE_CODES: ReadonlySet<string> = new Set([
  'AUDIT_IN_PROGRESS',
  'RATE_LIMITED',
  'UPSTREAM_TIMEOUT',
  'DEPENDENCY_UNAVAILABLE',
  'PSI_UNAVAILABLE',
]);

export function isRetryableCode(code: UiFailureCode): boolean {
  return RETRYABLE_CODES.has(code);
}

/**
 * Human hint from a documented `Retry-After` value in whole seconds. SitePulse
 * never retries automatically; this only tells the user when to come back.
 */
export function retryHint(retryAfterSeconds: number | undefined): string | null {
  if (retryAfterSeconds === undefined || retryAfterSeconds <= 0) return null;
  const minutes = Math.ceil(retryAfterSeconds / 60);
  if (minutes <= 1) return 'You can try again in about a minute — SitePulse does not retry automatically.';
  return `You can try again in about ${minutes} minutes — SitePulse does not retry automatically.`;
}
