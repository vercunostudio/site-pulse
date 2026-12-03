import assert from 'node:assert/strict';
import { Readable } from 'node:stream';

import type { AuditErrorCode } from '../../src/lib/contracts';
import { createPostAuditsHandler } from '../../src/lib/server/audits/post';
import { createGetReportHandler } from '../../src/lib/server/audits/report';
import type { AuditEnvironment } from '../../src/lib/server/config';
import { preflightPsiTarget, runPsiAudit } from '../../src/lib/server/psi';
import type { PsiRequest } from '../../src/lib/server/psi/transport';
import { createAuditStore, type RedisCommand } from '../../src/lib/server/store';
import { ADMISSION_SCRIPT, COMMIT_SCRIPT, IP_LIMIT_SCRIPT, RELEASE_SCRIPT, SHARE_SCRIPT } from '../../src/lib/server/store/scripts';
import { createFakeRedis } from '../store/fake-redis';
import complete from '../psi/fixtures/complete.json';

export const ORIGIN = 'https://sitepulse.fixture.dev';
export const TARGET = 'https://fixture-site.dev/private-test-path';
export const API_KEY = 'offline-route-psi-key';
export const REDIS_TOKEN = 'offline-route-redis-token';
export const HMAC_SECRET = 'offline-route-hmac-secret';
export const ENV = {
  AUDITS_ENABLED: 'true',
  APP_ORIGIN: ORIGIN,
  PSI_API_KEY: API_KEY,
  UPSTASH_REDIS_REST_URL: 'https://redis.fixture.dev',
  UPSTASH_REDIS_REST_TOKEN: REDIS_TOKEN,
  AUDIT_HMAC_SECRET: HMAC_SECRET,
  VERCEL: '1',
  VERCEL_ENV: 'preview',
} satisfies AuditEnvironment;

type Stage = 'ip' | 'cache' | 'admit' | 'commit' | 'release' | 'share' | 'get-share';
const SCRIPTS = new Map<unknown, Stage>([
  [IP_LIMIT_SCRIPT, 'ip'], [ADMISSION_SCRIPT, 'admit'], [COMMIT_SCRIPT, 'commit'],
  [RELEASE_SCRIPT, 'release'], [SHARE_SCRIPT, 'share'],
]);

type HarnessOptions = {
  env?: AuditEnvironment;
  response?: unknown;
  upstream?: PsiRequest;
  address?: (hostname: string) => string;
  redis?: (
    stage: Stage,
    command: RedisCommand,
    run: () => Promise<unknown>,
    fake: ReturnType<typeof createFakeRedis>,
  ) => Promise<unknown>;
};

export function makeHarness(options: HarnessOptions = {}) {
  let time = Date.UTC(2026, 11, 2, 12);
  const now = () => time;
  const fake = createFakeRedis({ now });
  const stages: string[] = [];
  const env = { ...ENV, ...options.env };
  const openStore: typeof createAuditStore = (config) => createAuditStore({
    ...config,
    now,
    executor: async (command) => {
      const stage = command[0] === 'GET'
        ? (String(command[1]).includes(':share:') ? 'get-share' : 'cache')
        : SCRIPTS.get(command[1]);
      assert.ok(stage);
      stages.push(stage);
      const run = () => fake.executor(command);
      return options.redis ? options.redis(stage, command, run, fake) : run();
    },
  });
  const resolver = (stage: 'dns' | 'final-dns') => ({
    resolve4: async (hostname: string) => {
      stages.push(stage);
      return [options.address?.(hostname) ?? '8.8.8.8'];
    },
    resolve6: async () => [],
    cancel() {},
  });
  const post = createPostAuditsHandler({
    env,
    now,
    openStore,
    preflight: (url) => preflightPsiTarget(url, () => resolver('dns')),
    runAudit: (target, { signal } = {}) => runPsiAudit(target, {
      signal,
      request: async (...args) => {
        stages.push('psi');
        return options.upstream ? options.upstream(...args) : jsonUpstream(options.response ?? complete);
      },
      createFinalResolver: () => resolver('final-dns'),
    }),
  });
  const get = createGetReportHandler({ env, openStore });
  return {
    env, fake, stages, now,
    advance(ms: number) { time += ms; },
    post,
    get: (id: string) => get(new Request(ORIGIN + '/r/' + id), { params: Promise.resolve({ id }) }),
  };
}

export function jsonUpstream(payload: unknown, statusCode = 200): Awaited<ReturnType<PsiRequest>> {
  return {
    statusCode,
    headers: {},
    body: Readable.from([Buffer.from(JSON.stringify(payload))]),
  };
}

export function auditRequest(
  payload: unknown = { url: TARGET },
  headers: Record<string, string | undefined> = {},
  raw?: BodyInit,
  signal?: AbortSignal,
): Request {
  const requestHeaders = new Headers({
    'Content-Type': 'application/json',
    Origin: ORIGIN,
    'X-Vercel-Forwarded-For': '203.0.113.11',
  });
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) requestHeaders.delete(name);
    else requestHeaders.set(name, value);
  }
  const init: RequestInit & { duplex: 'half' } = {
    method: 'POST',
    headers: requestHeaders,
    body: raw ?? JSON.stringify(payload),
    duplex: 'half',
    signal,
  };
  return new Request(ORIGIN + '/api/audits', init);
}

export function assertRedacted(text: string) {
  for (const privateValue of [API_KEY, REDIS_TOKEN, HMAC_SECRET, 'private-test-path', '203.0.113.11']) {
    assert.ok(!text.includes(privateValue), 'response exposed a fixture secret or private value');
  }
}

export async function expectAuditError(response: Response, status: number, code: AuditErrorCode) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const text = await response.text();
  assertRedacted(text);
  const body = JSON.parse(text);
  assert.deepEqual(Object.keys(body), ['error']);
  assert.deepEqual(Object.keys(body.error).sort(), ['code', 'message', 'requestId']);
  assert.equal(body.error.code, code);
  assert.match(body.error.requestId, /^[0-9a-f-]{36}$/i);
  assert.equal(typeof body.error.message, 'string');
  return body.error.requestId as string;
}
