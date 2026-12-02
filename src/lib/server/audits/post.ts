import 'server-only';

import { Resolver } from 'node:dns/promises';
import { addAbortListener } from 'node:events';
import { isIP } from 'node:net';

import { buildAuditSnapshot } from '../../audit';
import type { AuditRequest, AuditResponse, ShareOutcome } from '../../contracts';
import { AuditConfigurationError, readPostAuditConfig, type AuditEnvironment } from '../config';
import { preflightPsiTarget, PsiError, runPsiAudit } from '../psi';
import {
  createAuditStore,
  IP_WINDOW_MS,
  isValidShareId,
  LEASE_TTL_SECONDS,
  REDIS_DEADLINE_MS,
  StoreError,
  type AuditStore,
} from '../store';
import { parseAuditTarget } from '../target';
import { auditError, AuditHttpError, auditJson, readAuditRequest } from './http';
import { publicSnapshot } from './public-snapshot';

// Leave time within the 100-second application budget for an outstanding Redis
// operation and, if necessary, one token-checked release.
const WORK_DEADLINE_MS = 100_000 - 2 * REDIS_DEADLINE_MS;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const SHARE_UNAVAILABLE = { status: 'unavailable', reason: 'store_unavailable' } as const;

async function cancellablePreflight(url: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const resolver = new Resolver();
  const abort = addAbortListener(signal, () => resolver.cancel());
  try {
    return await preflightPsiTarget(url, () => resolver);
  } finally {
    abort[Symbol.dispose]();
  }
}

type RouteDependencies = {
  env?: AuditEnvironment;
  openStore?: typeof createAuditStore;
  preflight?: typeof cancellablePreflight;
  runAudit?: typeof runPsiAudit;
  now?: () => number;
};

function trustedIp(headers: Headers, trustVercelIp: boolean): string | undefined {
  if (!trustVercelIp) return;
  // On direct Vercel deployments this is the platform-provided client IP.
  const ip = headers.get('x-vercel-forwarded-for');
  if (ip && !ip.includes('%') && isIP(ip)) return ip;
}

function secondsUntilBoundary(now: number, windowMs: number): number {
  return Math.max(1, Math.ceil((windowMs - now % windowMs) / 1_000));
}

function checkedCache(value: unknown, expectedOrigin: string): AuditResponse['audit'] {
  const audit = publicSnapshot(value);
  if (audit?.status !== 'complete' || audit.target.submittedOrigin !== expectedOrigin) {
    throw new AuditHttpError('DEPENDENCY_UNAVAILABLE');
  }
  return audit;
}

type Reservation = { canonicalUrl: string; leaseToken: string };

async function releaseAfterFailure(store: AuditStore, reservation: Reservation): Promise<void> {
  try {
    await store.releaseLease(reservation);
  } catch {
    // The lease expires on its own. This must not replace the original error.
  }
}

async function replyWithAudit(
  store: AuditStore,
  audit: AuditResponse['audit'],
  cache: AuditResponse['cache'],
  { share, includeAi }: Required<AuditRequest>,
  mayShare: boolean,
): Promise<Response> {
  let shareOutcome: ShareOutcome = { status: 'not_requested' };
  if (share) {
    shareOutcome = SHARE_UNAVAILABLE;
    if (mayShare) {
      try {
        const outcome = await store.createShare(audit);
        shareOutcome = outcome.outcome === 'created'
          ? { status: 'created', path: `/r/${outcome.id}`, expiresAt: outcome.expiresAt }
          : { status: 'unavailable', reason: 'rate_limited' };
      } catch {
        // An unconfirmed write cannot produce a public link or be retried.
      }
    }
  }

  const body: AuditResponse = {
    audit,
    cache,
    share: shareOutcome,
    ai: includeAi ? { status: 'unavailable', reason: 'disabled' } : { status: 'not_requested' },
  };
  return auditJson(body);
}

export function createPostAuditsHandler({
  env = process.env,
  openStore = createAuditStore,
  preflight = cancellablePreflight,
  runAudit = runPsiAudit,
  now = Date.now,
}: RouteDependencies = {}) {
  return async function postAudits(request: Request): Promise<Response> {
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), WORK_DEADLINE_MS);
    const signal = AbortSignal.any([request.signal, deadline.signal]);
    try {
      const config = readPostAuditConfig(env);
      if (!config) return auditError('AUDITS_DISABLED');

      const input = await readAuditRequest(request, config.origin, signal);
      const parsed = parseAuditTarget(input.url);
      if (!parsed.ok) return auditError(parsed.code);
      const { url: canonicalUrl, origin } = parsed.value;

      signal.throwIfAborted();
      const store = openStore(config.store);
      const identity = store.hashIdentity(trustedIp(request.headers, config.trustVercelIp));
      const ipLimit = await store.limitPerIp(identity);
      if (ipLimit === 'rate_limited') {
        return auditError('RATE_LIMITED', secondsUntilBoundary(now(), IP_WINDOW_MS));
      }
      if (ipLimit !== 'allowed') throw new AuditHttpError('DEPENDENCY_UNAVAILABLE');

      signal.throwIfAborted();
      const cached = await store.getSnapshot(canonicalUrl);
      signal.throwIfAborted();
      if (cached !== null) return await replyWithAudit(store, checkedCache(cached, origin), 'hit', input, true);

      const target = await preflight(canonicalUrl, signal);
      signal.throwIfAborted();
      if (!target.ok) return auditError(target.code);
      if (target.value.url !== canonicalUrl) throw new AuditHttpError('INTERNAL_ERROR');

      // This is the only reservation attempt. Its EVAL rechecks the cache, checks
      // the lease and all quotas, then charges and acquires the lease atomically.
      const decision = await store.admitAudit({ canonicalUrl });
      if (decision.outcome === 'cache_hit') {
        signal.throwIfAborted();
        return await replyWithAudit(store, checkedCache(decision.snapshot, origin), 'hit', input, true);
      }
      if (decision.outcome === 'lease_conflict') return auditError('AUDIT_IN_PROGRESS', LEASE_TTL_SECONDS);
      if (decision.outcome === 'rate_limited') {
        return auditError('RATE_LIMITED', secondsUntilBoundary(now(), decision.budget === 'minute' ? MINUTE_MS : DAY_MS));
      }
      if (decision.outcome !== 'admitted' || !isValidShareId(decision.leaseToken)) {
        throw new AuditHttpError('DEPENDENCY_UNAVAILABLE');
      }

      const reservation = { canonicalUrl, leaseToken: decision.leaseToken };
      let audit: AuditResponse['audit'];
      try {
        signal.throwIfAborted();
        const measured = await runAudit(target.value, { signal });
        const snapshot = publicSnapshot(buildAuditSnapshot(measured));
        signal.throwIfAborted();
        if (!snapshot || snapshot.target.submittedOrigin !== origin) throw new AuditHttpError('AUDIT_FAILED');
        audit = snapshot;
      } catch (error) {
        await releaseAfterFailure(store, reservation);
        throw error;
      }

      let completed = false;
      try {
        const result = await store.completeAudit({ ...reservation, snapshot: audit });
        completed = result.outcome === (audit.status === 'complete' ? 'committed' : 'released');
      } catch {
        await releaseAfterFailure(store, reservation);
      }
      return await replyWithAudit(store, audit, 'miss', input, completed && !signal.aborted);
    } catch (error) {
      if (signal.aborted) return auditError('UPSTREAM_TIMEOUT');
      if (error instanceof AuditHttpError) return auditError(error.code);
      if (error instanceof StoreError || error instanceof AuditConfigurationError) {
        return auditError('DEPENDENCY_UNAVAILABLE');
      }
      if (error instanceof PsiError) return auditError(error.code ?? 'UPSTREAM_TIMEOUT');
      return auditError('INTERNAL_ERROR');
    } finally {
      clearTimeout(timer);
    }
  };
}
