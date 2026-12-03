import 'server-only';

import type { AuditErrorCode } from '../../contracts';

export type StoreErrorKind =
  | 'unavailable'
  | 'timeout'
  | 'invalid_configuration'
  | 'invalid_share_id'
  | 'invalid_snapshot'
  | 'ambiguous';

const ERROR_CODES: Record<StoreErrorKind, AuditErrorCode> = {
  unavailable: 'DEPENDENCY_UNAVAILABLE',
  timeout: 'DEPENDENCY_UNAVAILABLE',
  invalid_configuration: 'DEPENDENCY_UNAVAILABLE',
  invalid_share_id: 'INVALID_REQUEST',
  invalid_snapshot: 'AUDIT_FAILED',
  ambiguous: 'INTERNAL_ERROR',
};

export class StoreError extends Error {
  readonly name = 'StoreError';
  readonly kind: StoreErrorKind;
  readonly code: AuditErrorCode;

  constructor(kind: StoreErrorKind, message = `Store operation failed (${kind}).`) {
    super(message);
    this.kind = kind;
    this.code = ERROR_CODES[kind];
  }
}
