/**
 * Client-side pre-check for the hero URL field (WP06D.1). This is cosmetic
 * input hygiene only: it mirrors the public rules in docs/SECURITY_REQUIREMENTS.md
 * so visitors get fast feedback. The server (WP02 policy + WP07 route) remains
 * the trust boundary and revalidates everything; this helper never approves an
 * audit and is deliberately lenient where the policy is ambiguous.
 */
export type UrlCheck = { ok: true; value: string } | { ok: false; reason: string };

/** Rejects ASCII control characters, spaces inside the URL and backslashes. */
function hasForbiddenCharacters(value: string): boolean {
  return /[\u0000-\u001f\u007f\\\s]/.test(value);
}

export function checkUrl(raw: string): UrlCheck {
  const value = raw.trim();
  if (value === '') return { ok: false, reason: 'Enter a website URL, like example.com.' };
  if (value.length > 2048) return { ok: false, reason: 'Keep the URL under 2048 characters.' };
  if (hasForbiddenCharacters(value)) {
    return { ok: false, reason: 'Remove spaces or special control characters from the URL.' };
  }

  if (value.includes('?') || value.includes('#')) {
    return { ok: false, reason: 'Remove the query string or fragment from the URL.' };
  }

  // Scheme handling: http(s) allowed, bare hostnames default to https, anything else is rejected.
  let host = value;
  if (/^[a-z][a-z\d+\-.]*:/i.test(value)) {
    const scheme = value.slice(0, value.indexOf(':')).toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return { ok: false, reason: 'Use an http or https web address.' };
    }
    host = value.slice(value.indexOf(':') + 1);
  }

  // Strip one leading // so we can inspect the authority the way the policy does.
  if (host.startsWith('//')) host = host.slice(2);
  const authorityEnd = Math.min(
    ...['/', '?', '#'].map((mark) => {
      const at = host.indexOf(mark);
      return at === -1 ? Number.MAX_SAFE_INTEGER : at;
    }),
  );
  const authority = host.slice(0, authorityEnd === Number.MAX_SAFE_INTEGER ? undefined : authorityEnd);
  if (authority === '') return { ok: false, reason: 'Enter a website URL, like example.com.' };
  if (authority.includes('@')) {
    return { ok: false, reason: 'Credentials in the URL are not allowed.' };
  }
  if (/[[]/.test(authority)) {
    return { ok: false, reason: 'Enter a domain name — raw IP addresses are not audited.' };
  }

  const port = authority.match(/:(\d+)$/);
  if (port) {
    const isStandardForScheme = (port[1] === '443' && !/^http:/i.test(value))
      || (port[1] === '80' && !/^https:/i.test(value));
    if (!isStandardForScheme) {
      return { ok: false, reason: 'Only the standard port for the scheme is supported.' };
    }
  }

  const hostname = authority.replace(/:\d+$/, '').toLowerCase().replace(/\.$/, '');
  if (hostname === '' || !hostname.includes('.')) {
    return { ok: false, reason: 'Enter a full domain with a suffix, like example.com.' };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    return { ok: false, reason: 'Enter a domain name — raw IP addresses are not audited.' };
  }
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')
    || hostname.endsWith('.internal') || hostname === 'metadata.google.internal') {
    return { ok: false, reason: 'Only public websites can be audited.' };
  }
  const labels = hostname.split('.');
  if (labels.some((label) => label === '' || label.length > 63)) {
    return { ok: false, reason: 'That domain is not a valid public address.' };
  }

  return { ok: true, value: /^https?:/i.test(value) ? value : `https://${value}` };
}
