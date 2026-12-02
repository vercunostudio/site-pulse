import { createFakeRedis } from './fake-redis';
import { createAuditStore, type AuditStore } from '../../src/lib/server/store';
import { buildAuditSnapshot } from '../../src/lib/audit';
import type { AuditSnapshot } from '../../src/lib/contracts';

export const STORE_SECRET = 'offline-store-test-hmac-secret';

export type StoreHarness = {
  store: AuditStore;
  fake: ReturnType<typeof createFakeRedis>;
  nowMs: number;
  advance: (ms: number) => void;
};

/** Deterministic store harness: injectable clock + in-memory Redis fake. */
export function makeStore(overrides: Partial<Parameters<typeof createAuditStore>[0]> = {}): StoreHarness {
  const harness: StoreHarness = {
    nowMs: 1_700_000_000_000,
    advance(ms) {
      harness.nowMs += ms;
    },
    store: undefined as unknown as AuditStore,
    fake: undefined as unknown as ReturnType<typeof createFakeRedis>,
  };
  const now = () => harness.nowMs;
  const fake = createFakeRedis({ now });
  harness.fake = fake;
  harness.store = createAuditStore({
    namespace: 'test',
    restUrl: 'https://store-test.invalid',
    restToken: 'offline-store-token',
    hmacSecret: STORE_SECRET,
    now,
    executor: fake.executor,
    ...overrides,
  });
  return harness;
}

const available = (value: number) => ({ status: 'available', value } as const);

export function completeSnapshot(): AuditSnapshot {
  return buildAuditSnapshot({
    source: 'psi',
    strategy: 'mobile',
    observedAt: '2026-11-10T08:30:09.123Z',
    target: {
      submittedOrigin: 'https://fixture-site.dev',
      auditedOrigin: 'https://www.fixture-site.dev',
    },
    lighthouseVersion: '13.2.0',
    rawCategories: {
      performance: available(0.8),
      accessibility: available(0.9),
      seo: available(1),
      bestPractices: available(0.7),
    },
    lab: {
      lcpMs: available(2114.25),
      cls: available(0),
      tbtMs: available(0),
    },
    security: { https: { status: 'pass' }, strongHsts: { status: 'pass' } },
    signals: {},
  });
}

export function partialSnapshot(): AuditSnapshot {
  return buildAuditSnapshot({
    source: 'psi',
    strategy: 'mobile',
    observedAt: '2026-11-10T08:30:09.123Z',
    target: {
      submittedOrigin: 'https://fixture-site.dev',
      auditedOrigin: 'https://www.fixture-site.dev',
    },
    lighthouseVersion: '13.2.0',
    rawCategories: {
      performance: available(0.8),
      accessibility: { status: 'unavailable', reason: 'invalid_data' },
      seo: { status: 'unavailable', reason: 'not_reported' },
      bestPractices: available(0.7),
    },
    lab: { lcpMs: available(2114.25), cls: available(0), tbtMs: { status: 'unavailable', reason: 'not_reported' } },
    security: { https: { status: 'pass' }, strongHsts: { status: 'unavailable', reason: 'not_applicable' } },
    signals: {},
  });
}

export function urlVariant(index: number): string {
  return `https://fixture-site.dev/page-${index}`;
}
