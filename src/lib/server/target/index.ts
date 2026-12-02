import { NODATA } from 'node:dns';
import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';

import type { AuditErrorCode } from '../../contracts';
import { classifyAddress } from './public-address';

const MAX_URL_LENGTH = 2_048;
const DNS_DEADLINE_MS = 3_000;
const HTTP_SCHEME = /^https?:\/\//i;
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

// SitePulse denies special-use and infrastructure names before querying DNS.
// https://www.iana.org/assignments/special-use-domain-names
const PROHIBITED_DOMAINS = [
  'alt',
  'arpa',
  'corp',
  'example',
  'example.com',
  'example.net',
  'example.org',
  'home',
  'internal',
  'invalid',
  'local',
  'localdomain',
  'localhost',
  'mail',
  'metadata.packet.net',
  'metadata.platformequinix.com',
  'onion',
  'test',
];

const FINAL_URL_FIELDS = ['mainDocumentUrl', 'finalUrl', 'finalDisplayedUrl'] as const;

export type TargetPolicyErrorCode = Extract<
  AuditErrorCode,
  'INVALID_REQUEST' | 'TARGET_NOT_PUBLIC' | 'TARGET_UNVERIFIABLE'
  | 'AUDIT_FAILED' | 'FINAL_TARGET_REJECTED'
>;

type TargetPolicyResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: TargetPolicyErrorCode };

type AuditTarget = Readonly<{ url: string; hostname: string; origin: string }>;
type FinalUrls = Partial<Record<(typeof FINAL_URL_FIELDS)[number], unknown>>;

export type TargetResolver = {
  resolve4(hostname: string): Promise<string[]>;
  resolve6(hostname: string): Promise<string[]>;
  cancel(): void;
};

type ResolverFactory = () => TargetResolver;
type DnsResult = 'public' | 'non_public' | 'unverifiable';
type FamilyResult = DnsResult | 'empty';

function failure(code: TargetPolicyErrorCode): { ok: false; code: TargetPolicyErrorCode } {
  return { ok: false, code };
}

function parseTarget(input: unknown, source: 'submitted' | 'final'): TargetPolicyResult<AuditTarget> {
  // WHATWG URL strips some controls, so check the original text before parsing.
  if (typeof input !== 'string' || /[\x00-\x1f\x7f-\x9f\\]/.test(input)) {
    return failure('INVALID_REQUEST');
  }

  const value = input.trim();
  if (!value || value.length > MAX_URL_LENGTH || /\s/.test(value)) {
    return failure('INVALID_REQUEST');
  }

  const scheme = HTTP_SCHEME.exec(value)?.[0];
  if (source === 'submitted' && /[?#]/.test(value)) {
    return failure('INVALID_REQUEST');
  }
  if (source === 'final' && (!scheme || value !== input)) {
    return failure('INVALID_REQUEST');
  }

  const authority = value.slice(scheme?.length ?? 0).split(/[/?#]/, 1)[0];
  if (!authority || /[@%]/.test(authority) || authority.endsWith(':')) {
    return failure('INVALID_REQUEST');
  }

  const url = URL.parse(scheme ? value : 'https://' + value);
  if (!url || url.port !== '') {
    return failure('INVALID_REQUEST');
  }

  const { hostname } = url;
  if (hostname.startsWith('[') || isIP(hostname)) {
    return failure('TARGET_NOT_PUBLIC');
  }

  const labels = hostname.split('.');
  if (hostname.length > 253 || !labels.every((label) => DNS_LABEL.test(label))) {
    return failure('INVALID_REQUEST');
  }
  if (labels.length < 2 || PROHIBITED_DOMAINS.some(
    (domain) => hostname === domain || hostname.endsWith('.' + domain),
  )) {
    return failure('TARGET_NOT_PUBLIC');
  }

  url.search = '';
  url.hash = '';
  if (url.href.length > MAX_URL_LENGTH) {
    return failure('INVALID_REQUEST');
  }

  return { ok: true, value: { url: url.href, hostname, origin: url.origin } };
}

async function checkFamily(
  query: () => Promise<string[]>,
  family: 4 | 6,
): Promise<FamilyResult> {
  try {
    const addresses = await query();
    if (!Array.isArray(addresses)) return 'unverifiable';

    const classifications = Array.from(addresses, (address) => classifyAddress(address, family));
    if (classifications.includes('non_public')) return 'non_public';
    if (classifications.includes('invalid')) return 'unverifiable';
    return classifications.length > 0 ? 'public' : 'empty';
  } catch (error) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === NODATA
      ? 'empty'
      : 'unverifiable';
  }
}

async function checkHostname(hostname: string, resolver: TargetResolver): Promise<DnsResult> {
  const results = await Promise.all([
    checkFamily(() => resolver.resolve4(hostname), 4),
    checkFamily(() => resolver.resolve6(hostname), 6),
  ]);

  if (results.includes('non_public')) return 'non_public';
  if (results.includes('unverifiable')) return 'unverifiable';
  return results.includes('public') ? 'public' : 'unverifiable';
}

async function checkHostnames(
  hostnames: Iterable<string>,
  createResolver: ResolverFactory,
): Promise<DnsResult> {
  let resolver: TargetResolver;
  try {
    resolver = createResolver();
  } catch {
    return 'unverifiable';
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<'unverifiable'>((resolve) => {
    timer = setTimeout(() => resolve('unverifiable'), DNS_DEADLINE_MS);
  });

  const checks = Promise.all(
    Array.from(hostnames, (hostname) => checkHostname(hostname, resolver)),
  ).then((results) => {
    if (results.includes('non_public')) return 'non_public' as const;
    return results.every((result) => result === 'public') ? 'public' : 'unverifiable';
  });

  try {
    return await Promise.race([checks, deadline]);
  } finally {
    clearTimeout(timer);
    resolver.cancel();
  }
}

/** Normalize input and reject prohibited names without DNS, before looking up the audit cache. */
export function parseAuditTarget(input: unknown): TargetPolicyResult<AuditTarget> {
  return parseTarget(input, 'submitted');
}

/** Check every DNS answer on cache misses. Valid DNS is a preflight signal only. */
export async function validateAuditTarget(
  input: unknown,
  createResolver: ResolverFactory = () => new Resolver(),
): Promise<TargetPolicyResult<AuditTarget>> {
  const target = parseAuditTarget(input);
  if (!target.ok) return target;

  const result = await checkHostnames([target.value.hostname], createResolver);
  if (result === 'non_public') return failure('TARGET_NOT_PUBLIC');
  if (result === 'unverifiable') return failure('TARGET_UNVERIFIABLE');
  return target;
}

/** Only the selected origin leaves this boundary. Google handles page navigation. */
export async function validateFinalAuditTarget(
  urls: FinalUrls,
  createResolver: ResolverFactory = () => new Resolver(),
): Promise<TargetPolicyResult<{ auditedOrigin: string }>> {
  const hostnames = new Set<string>();
  let auditedOrigin: string | undefined;

  for (const field of FINAL_URL_FIELDS) {
    if (urls[field] === undefined) continue;
    const target = parseTarget(urls[field], 'final');
    if (!target.ok) return failure('FINAL_TARGET_REJECTED');

    auditedOrigin ??= target.value.origin;
    hostnames.add(target.value.hostname);
  }

  if (auditedOrigin === undefined) return failure('AUDIT_FAILED');
  const result = await checkHostnames(hostnames, createResolver);
  if (result !== 'public') return failure('FINAL_TARGET_REJECTED');

  return { ok: true, value: { auditedOrigin } };
}
