/**
 * Pure helpers for the share outcome (docs/API_CONTRACTS.md `ShareOutcome`).
 * The API returns a relative path (`/r/<id>`) and an absolute `expiresAt`
 * instant; the UI turns those into a copyable absolute link and an honest
 * expiry sentence. Share is opt-in only and expires after seven days —
 * the wording here stays aligned with that contract.
 */

/** Canonical base64url for 16 bytes ends in A, Q, g or w (zero padding bits). */
export function isSharePath(path: unknown): path is `/r/${string}` {
  return typeof path === 'string' && path.length === 25 && /^\/r\/[A-Za-z0-9_-]{21}[AQgw]$/.test(path);
}

/** Builds the absolute share URL from the page origin and the returned path. */
export function buildShareUrl(path: string, origin: string): string | null {
  if (!isSharePath(path)) return null;
  try {
    const base = new URL(origin);
    if (base.origin !== origin || (base.protocol !== 'https:' && base.protocol !== 'http:')) return null;
    return new URL(path, base).href;
  } catch {
    return null;
  }
}

/**
 * Formats an ISO 8601 UTC instant the same way report timestamps are shown:
 * sliced, never re-parsed through a timezone, so server and client agree.
 * `2026-12-10T08:00:00.000Z` -> `2026-12-10 08:00 UTC`.
 */
export function formatInstant(iso: string): string {
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 16);
  if (date.length !== 10 || time.length !== 5) return iso;
  return `${date} ${time} UTC`;
}

/** The standing sentence shown with a created share link. */
export function shareExpiryCopy(expiresAt: string): string {
  return `Anyone with this link can open the report for seven days. It expires ${formatInstant(expiresAt)}.`;
}

/** Copy for a share outcome that could not be created (docs/API_CONTRACTS.md). */
export function shareUnavailableCopy(reason: 'rate_limited' | 'store_unavailable'): string {
  return reason === 'rate_limited'
    ? 'The share limit has been reached for today. The report itself is unaffected.'
    : 'Share storage is temporarily unavailable. A share link could not be confirmed. The report itself is unaffected.';
}
