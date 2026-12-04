import 'server-only';

import type { AuditSnapshot, Metric, SecurityCheck } from '../../contracts';
import { createRestExecutor, evalResult, MAX_SNAPSHOT_BYTES, type RedisCommand, type RedisExecutor } from './client';
import { StoreError } from './errors';
import { cacheHmac, createStoreCrypto, hashRequesterIdentity, hostCapHmac, isValidShareId } from './keys';
import { ADMISSION_SCRIPT, COMMIT_SCRIPT, IP_LIMIT_SCRIPT, RELEASE_SCRIPT, SHARE_SCRIPT } from './scripts';

/** Documented policy values — do not change without owner approval. */
export const IP_LIMIT_MAX = 3; // per fixed 10-minute UTC window
export const IP_WINDOW_MS = 600_000;
export const AUDITS_PER_MINUTE = 5; // global, per UTC minute
export const AUDITS_PER_DAY = 100; // global, per UTC day
export const AUDITS_PER_HOSTNAME_DAY = 10;
export const SHARES_PER_DAY = 100;
export const LEASE_TTL_SECONDS = 125;
export const CACHE_TTL_SECONDS = 900; // 15 minutes
export const SHARE_TTL_SECONDS = 604_800; // seven days

/** Small buffer so window counters always outlive their window. */
const TTL_SKEW_SECONDS = 5;

export type AuditStoreConfig = {
  /** Deployment keyspace separating Preview and Production. */
  namespace: string;
  restUrl: string;
  restToken: string;
  hmacSecret: string;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
  /** Injectable Redis executor for tests; defaults to the Upstash REST client. */
  executor?: RedisExecutor;
};

export type AdmissionOutcome =
  | { outcome: 'admitted'; leaseToken: string }
  | { outcome: 'cache_hit'; snapshot: AuditSnapshot }
  | { outcome: 'lease_conflict' }
  | { outcome: 'rate_limited'; budget: 'minute' | 'day' | 'host' };

export type CompletionOutcome =
  | { outcome: 'committed' }
  | { outcome: 'released' }
  | { outcome: 'stale_lease' };

export type ShareCreation =
  | { outcome: 'created'; id: string; expiresAt: string }
  | { outcome: 'rate_limited' };

export type AuditStore = {
  /** 3/IP per fixed 10-minute UTC window, applied to every valid POST. */
  limitPerIp(identityHash: string): Promise<'allowed' | 'rate_limited'>;
  /** Reads the 15-minute cache; null on miss, expiry or invalid shape. */
  getSnapshot(canonicalUrl: string): Promise<AuditSnapshot | null>;
  /** Single atomic admission: cache recheck, lease, and all budget caps. */
  admitAudit(input: { canonicalUrl: string }): Promise<AdmissionOutcome>;
  /** Commits a complete snapshot under the lease token, or just releases. */
  completeAudit(input: { canonicalUrl: string; leaseToken: string; snapshot: AuditSnapshot }): Promise<CompletionOutcome>;
  /** Token-compared lease release; never refunds charged counters. */
  releaseLease(input: { canonicalUrl: string; leaseToken: string }): Promise<'released' | 'stale_lease'>;
  /** Opt-in share: atomic daily cap + immutable 7-day snapshot. */
  createShare(snapshot: AuditSnapshot): Promise<ShareCreation>;
  /** Format-validated share lookup; null for unknown or expired IDs. */
  getShare(id: string): Promise<AuditSnapshot | null>;
  /** HMAC identity for per-IP limiting (never stores raw IPs). */
  hashIdentity(rawIp: string | undefined): string;
};

const NAMESPACE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function assertConfigured(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new StoreError('invalid_configuration', `${label} is required.`);
  }
  return value;
}

export function createAuditStore(config: AuditStoreConfig): AuditStore {
  const namespace = assertConfigured(config.namespace, 'Store namespace');
  const restUrl = assertConfigured(config.restUrl, 'Upstash REST URL');
  const restToken = assertConfigured(config.restToken, 'Upstash REST token');
  const hmacSecret = assertConfigured(config.hmacSecret, 'Audit HMAC secret');
  if (!NAMESPACE_PATTERN.test(namespace)) {
    throw new StoreError('invalid_configuration', 'Store namespace must be 1-64 URL-safe characters.');
  }

  const crypto = createStoreCrypto(hmacSecret);
  const executor = config.executor
    ?? createRestExecutor({ restUrl, restToken });
  const now = config.now ?? Date.now;

  const key = (suffix: string) => `${namespace}:${suffix}`;
  const cacheKeyFor = (url: string) => key(`cache:${crypto.hmac('sitepulse:cache-key:v1', cacheHmac(crypto, url))}`);
  const leaseKeyFor = (url: string) => key(`lease:${cacheHmac(crypto, url)}`);

  const minuteWindow = (ms: number) => ({
    bucket: Math.floor(ms / 60_000),
    ttl: Math.ceil((60_000 - (ms % 60_000)) / 1000) + TTL_SKEW_SECONDS,
  });
  const utcDay = (ms: number) => {
    const date = new Date(ms);
    return {
      date: date.toISOString().slice(0, 10),
      ttl: Math.ceil((86_400_000 - (ms % 86_400_000)) / 1000) + TTL_SKEW_SECONDS,
    };
  };

  async function exec(command: RedisCommand): Promise<unknown> {
    try {
      return await executor(command);
    } catch (error) {
      if (error instanceof StoreError) throw error;
      // Never leak transport error text (it may carry URLs or headers).
      throw new StoreError('unavailable', 'Redis command failed.');
    }
  }

  function hostnameOf(canonicalUrl: string): string {
    try {
      return new URL(canonicalUrl).hostname;
    } catch {
      throw new StoreError('ambiguous', 'Canonical URL could not be parsed for hostname capping.');
    }
  }

  return {
    hashIdentity(rawIp) {
      return hashRequesterIdentity(crypto, rawIp);
    },

    async limitPerIp(identityHash) {
      const ms = now();
      const window = Math.floor(ms / IP_WINDOW_MS);
      const ttl = Math.ceil((IP_WINDOW_MS - (ms % IP_WINDOW_MS)) / 1000) + TTL_SKEW_SECONDS;
      const result = await exec([
        'EVAL', IP_LIMIT_SCRIPT, '1', key(`ip:${identityHash}:${window}`), IP_LIMIT_MAX, ttl,
      ]);
      if (result === 1) return 'allowed';
      if (result === 0) return 'rate_limited';
      throw new StoreError('ambiguous', 'Per-IP limiter returned an unexpected result.');
    },

    async getSnapshot(canonicalUrl) {
      const stored = await exec(['GET', cacheKeyFor(canonicalUrl)]);
      return parseStoredSnapshot(stored);
    },

    async admitAudit({ canonicalUrl }) {
      const ms = now();
      const minute = minuteWindow(ms);
      const day = utcDay(ms);
      const hostKey = key(`host:${day.date}:${hostCapHmac(crypto, hostnameOf(canonicalUrl))}`);
      const token = crypto.randomToken();
      const result = evalResult(await exec([
        'EVAL', ADMISSION_SCRIPT, '5',
        cacheKeyFor(canonicalUrl), leaseKeyFor(canonicalUrl),
        key(`gmin:${minute.bucket}`), key(`gday:${day.date}`), hostKey,
        token, minute.ttl, day.ttl, day.ttl,
        AUDITS_PER_MINUTE, AUDITS_PER_DAY, AUDITS_PER_HOSTNAME_DAY,
      ]));
      const [code, payload] = result as [unknown, unknown];
      if (code === 0 && result.length === 2 && payload === token) {
        return { outcome: 'admitted', leaseToken: token };
      }
      if (code === 2) return { outcome: 'lease_conflict' };
      if (code === 3 && (payload === 'minute' || payload === 'day' || payload === 'host')) {
        return { outcome: 'rate_limited', budget: payload };
      }
      if (code === 1) {
        const snapshot = parseStoredSnapshot(payload);
        if (!snapshot) throw new StoreError('invalid_snapshot', 'Cached snapshot failed validation during admission recheck.');
        return { outcome: 'cache_hit', snapshot };
      }
      throw new StoreError('ambiguous', 'Admission script returned an unexpected result.');
    },

    async completeAudit({ canonicalUrl, leaseToken, snapshot }) {
      const payload = JSON.stringify(snapshot);
      if (payload.length > MAX_SNAPSHOT_BYTES) {
        await this.releaseLease({ canonicalUrl, leaseToken });
        throw new StoreError('invalid_snapshot', 'Audit snapshot exceeds the contract payload cap.');
      }
      if (snapshot.status === 'complete') {
        const result = await exec([
          'EVAL', COMMIT_SCRIPT, '2', leaseKeyFor(canonicalUrl), cacheKeyFor(canonicalUrl),
          leaseToken, payload, CACHE_TTL_SECONDS,
        ]);
        if (result === 1) return { outcome: 'committed' };
        if (result === 0) return { outcome: 'stale_lease' };
      } else {
        // Partial results are never cached; release the lease instead.
        const released = await this.releaseLease({ canonicalUrl, leaseToken });
        if (released === 'released') return { outcome: 'released' };
      }
      throw new StoreError('ambiguous', 'Commit script returned an unexpected result.');
    },

    async releaseLease({ canonicalUrl, leaseToken }) {
      const result = await exec(['EVAL', RELEASE_SCRIPT, '1', leaseKeyFor(canonicalUrl), leaseToken]);
      if (result === 1) return 'released';
      if (result === 0) return 'stale_lease';
      throw new StoreError('ambiguous', 'Release script returned an unexpected result.');
    },

    async createShare(snapshot) {
      const payload = JSON.stringify(snapshot);
      if (payload.length > MAX_SNAPSHOT_BYTES) {
        throw new StoreError('invalid_snapshot', 'Share snapshot exceeds the contract payload cap.');
      }
      const ms = now();
      const day = utcDay(ms);
      const id = crypto.randomShareId();
      const result = await exec([
        'EVAL', SHARE_SCRIPT, '2', key(`sday:${day.date}`), key(`share:${id}`),
        day.ttl, SHARES_PER_DAY, SHARE_TTL_SECONDS, payload,
      ]);
      if (result === 1) {
        return { outcome: 'created', id, expiresAt: new Date(ms + SHARE_TTL_SECONDS * 1000).toISOString() };
      }
      if (result === 0) return { outcome: 'rate_limited' };
      throw new StoreError('ambiguous', 'Share script returned an unexpected result.');
    },

    async getShare(id) {
      if (!isValidShareId(id)) throw new StoreError('invalid_share_id', 'Share ID is not a valid format.');
      const stored = await exec(['GET', key(`share:${id}`)]);
      return parseStoredSnapshot(stored);
    },
  };
}

/** Light structural validation when reading stored snapshots (contract shape). */
function parseStoredSnapshot(stored: unknown): AuditSnapshot | null {
  if (stored === null || stored === undefined) return null;
  if (typeof stored !== 'string' || Buffer.byteLength(stored, 'utf8') > MAX_SNAPSHOT_BYTES) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const snapshot = parsed as Record<string, unknown>;
  if (snapshot.schemaVersion !== 1 || snapshot.scoringVersion !== 'sitepulse-v1') return null;
  if (snapshot.strategy !== 'mobile' || (snapshot.status !== 'complete' && snapshot.status !== 'partial')) return null;
  if (typeof snapshot.observedAt !== 'string' || typeof snapshot.lighthouseVersion !== 'string') return null;
  if (!isTarget(snapshot.target) || !isRecord(snapshot.categories) || !isRecord(snapshot.lab)
    || !isRecord(snapshot.security) || !isRecord(snapshot.health) || !Array.isArray(snapshot.recommendations)) {
    return null;
  }
  for (const metric of Object.values(snapshot.categories)) {
    if (!isMetric(metric)) return null;
  }
  for (const metric of Object.values(snapshot.lab)) {
    if (!isMetric(metric)) return null;
  }
  for (const check of Object.values(snapshot.security)) {
    if (!isSecurityCheck(check)) return null;
  }
  return snapshot as unknown as AuditSnapshot;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTarget(value: unknown): boolean {
  return isRecord(value)
    && typeof value.submittedOrigin === 'string'
    && typeof value.auditedOrigin === 'string';
}

function isMetric(value: unknown): value is Metric {
  if (!isRecord(value)) return false;
  if (value.status === 'available') return typeof value.value === 'number' && Number.isFinite(value.value);
  if (value.status === 'unavailable') {
    return value.reason === 'not_reported' || value.reason === 'invalid_data' || value.reason === 'not_applicable';
  }
  return false;
}

function isSecurityCheck(value: unknown): value is SecurityCheck {
  if (!isRecord(value)) return false;
  if (value.status === 'pass' || value.status === 'needs_attention') return true;
  if (value.status === 'unavailable') {
    return value.reason === 'not_reported' || value.reason === 'invalid_data' || value.reason === 'not_applicable';
  }
  return false;
}
