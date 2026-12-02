import type { AuditErrorCode } from '../../contracts';

const ERROR_CODES = {
  missing_credentials: 'DEPENDENCY_UNAVAILABLE',
  credentials_rejected: 'PSI_UNAVAILABLE',
  quota_exceeded: 'PSI_UNAVAILABLE',
  provider_unavailable: 'PSI_UNAVAILABLE',
  unexpected_status: 'AUDIT_FAILED',
  response_too_large: 'AUDIT_FAILED',
  invalid_response: 'AUDIT_FAILED',
  lighthouse_runtime_error: 'AUDIT_FAILED',
  missing_final_target: 'AUDIT_FAILED',
  unsafe_final_target: 'FINAL_TARGET_REJECTED',
  unvalidated_target: 'INTERNAL_ERROR',
  timeout: 'UPSTREAM_TIMEOUT',
  cancelled: null,
} as const satisfies Record<string, AuditErrorCode | null>;

export type PsiErrorKind = keyof typeof ERROR_CODES;

export class PsiError extends Error {
  readonly name = 'PsiError';
  readonly kind: PsiErrorKind;
  readonly code: (typeof ERROR_CODES)[PsiErrorKind];

  constructor(kind: PsiErrorKind) {
    super(`PageSpeed Insights audit failed (${kind}).`);
    this.kind = kind;
    this.code = ERROR_CODES[kind];
  }
}
