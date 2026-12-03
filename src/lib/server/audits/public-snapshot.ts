import 'server-only';

import { readLiveSnapshot } from '../../audit/public-snapshot';
import type { AuditResponse } from '../../contracts';
import { MAX_SNAPSHOT_BYTES } from '../store';
import { parseAuditTarget } from '../target';

function isCanonicalAuditOrigin(input: unknown): input is string {
  const target = parseAuditTarget(input);
  return target.ok && target.value.origin === input;
}

/** Validate and project the public DTO at the route boundary, including on cache and share reads. */
export function publicSnapshot(input: unknown): AuditResponse['audit'] | null {
  const snapshot = readLiveSnapshot(input, isCanonicalAuditOrigin);
  return snapshot && Buffer.byteLength(JSON.stringify(snapshot), 'utf8') <= MAX_SNAPSHOT_BYTES ? snapshot : null;
}
