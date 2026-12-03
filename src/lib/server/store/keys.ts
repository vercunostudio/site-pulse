import 'server-only';

import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

/**
 * Privacy-safe key and identifier derivation for the audit store.
 *
 * Raw target URLs, hostnames and requester IPs never appear in Redis keys:
 * every variable component is HMAC-SHA256'd under AUDIT_HMAC_SECRET with an
 * explicit domain separator (see SECURITY_REQUIREMENTS.md).
 */
const SEPARATOR = '\u0000';

export type StoreCrypto = {
  /** HMAC-SHA256 over domain-separated parts, base64url without padding. */
  hmac(...parts: string[]): string;
  /** Random lease token, 128 bits. */
  randomToken(): string;
  /** Share identifier: 16 random bytes, 22-char base64url without padding. */
  randomShareId(): string;
};

export function createStoreCrypto(secret: string): StoreCrypto {
  return {
    hmac(...parts: string[]) {
      return createHmac('sha256', secret)
        .update(parts.join(SEPARATOR), 'utf8')
        .digest('base64url');
    },
    randomToken() {
      return randomBytes(16).toString('base64url');
    },
    randomShareId() {
      return randomBytes(16).toString('base64url');
    },
  };
}

const IDENTITY_DOMAIN = 'sitepulse:request-identity:v1';
const IDENTITY_SHARED_BUCKET = 'shared-bucket';

/**
 * HMAC identity of a requester. IPv4 uses the canonical address; IPv6 uses the
 * /64 prefix (interface bits zeroed) per SECURITY_REQUIREMENTS.md. Unparseable
 * or missing identities fall into one limited shared bucket.
 */
export function hashRequesterIdentity(crypto: StoreCrypto, rawIp: string | undefined): string {
  if (rawIp !== undefined) {
    const family = isIP(rawIp);
    if (family === 4) return crypto.hmac(IDENTITY_DOMAIN, 'v4', rawIp);
    if (family === 6) {
      const prefix64 = ipv6Prefix64(rawIp);
      if (prefix64 !== undefined) return crypto.hmac(IDENTITY_DOMAIN, 'v6-64', prefix64);
    }
  }
  return crypto.hmac(IDENTITY_DOMAIN, IDENTITY_SHARED_BUCKET);
}

/** Expands an IPv6 address and returns the zeroed interface half (h1:h2:h3:h4). */
function ipv6Prefix64(input: string): string | undefined {
  let groups: string[];
  if (input.includes('::')) {
    if (input.split('::').length > 2) return undefined;
    const [head, tail] = input.split('::');
    const left = head === '' ? [] : head.split(':');
    const right = tail === '' ? [] : tail.split(':');
    const lastRight = right[right.length - 1];
    if (lastRight !== undefined && lastRight.includes('.')) {
      const embedded = right.pop();
      if (embedded === undefined) return undefined;
      const converted = embeddedIpv4ToGroups(embedded);
      if (converted === undefined) return undefined;
      right.push(...converted);
    }
    const missing = 8 - left.length - right.length;
    if (missing < 1 || missing > 6) return undefined;
    groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  } else {
    groups = input.split(':');
  }
  if (groups.length !== 8) return undefined;
  for (const group of groups) {
    if (!/^[0-9A-Fa-f]{1,4}$/.test(group)) return undefined;
  }
  return groups.slice(0, 4).map((group) => group.toLowerCase().padStart(4, '0')).join(':');
}

function embeddedIpv4ToGroups(embedded: string): string[] | undefined {
  const parts = embedded.split('.');
  if (parts.length !== 4) return undefined;
  const bytes = parts.map((part) => Number(part));
  if (bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) return undefined;
  return [
    ((bytes[0]! << 8) | bytes[1]!).toString(16),
    ((bytes[2]! << 8) | bytes[3]!).toString(16),
  ];
}

const CACHE_DOMAIN = 'sitepulse:cache:v1';
const HOST_CAP_DOMAIN = 'sitepulse:host-cap:v1';

/**
 * Cache key material: HMAC over the canonical URL, strategy, scoring version
 * and schema version (ARCHITECTURE.md). The deployment namespace is prefixed
 * outside the HMAC so Preview and Production use separate keyspaces.
 */
export function cacheHmac(crypto: StoreCrypto, canonicalUrl: string): string {
  return crypto.hmac(CACHE_DOMAIN, canonicalUrl, 'mobile', 'sitepulse-v1', '1');
}

/** Hostname-day cap key material; hostnames are never stored in the clear. */
export function hostCapHmac(crypto: StoreCrypto, hostname: string): string {
  return crypto.hmac(HOST_CAP_DOMAIN, hostname.toLowerCase());
}

const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/** Validates the /r/[id] format before any Redis lookup happens. */
export function isValidShareId(id: string): boolean {
  if (!SHARE_ID_PATTERN.test(id)) return false;
  const decoded = Buffer.from(id, 'base64url');
  return decoded.length === 16 && decoded.toString('base64url') === id;
}

export const SHARE_ID_BYTES = 16;
export const HMAC_INPUT_SEPARATOR = SEPARATOR;
