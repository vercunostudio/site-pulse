import 'server-only';

import { readPostAuditConfig, type AuditEnvironment } from '../../lib/server/config';

/**
 * Reads the same request-time configuration as the POST route, returning a
 * boolean for display. Admission and dependency checks still happen in POST.
 */
export function liveAuditsEnabled(env: AuditEnvironment = process.env): boolean {
  try {
    return readPostAuditConfig(env) !== null;
  } catch {
    // An incomplete or invalid configuration fails closed, exactly like the route.
    return false;
  }
}
