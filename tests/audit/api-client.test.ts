import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AuditResponse } from '../../src/lib/contracts';
import { CLIENT_AUDIT_DEADLINE_MS, requestAudit, requestAuditWithDeadline, type FetchLike } from '../../src/components/audit/api-client';
import { FAILURE_COPY } from '../../src/components/audit/error-copy';
import { completeSnapshot, partialSnapshot } from '../store/helpers';

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');
  return new Response(JSON.stringify(body), { ...init, headers });
}

type RecordedCall = { input: string; init: RequestInit | undefined };

function fakeFetch(responder: (call: RecordedCall, callIndex: number) => Response | Promise<Response>) {
  const calls: RecordedCall[] = [];
  const fetchImpl: FetchLike = async (input, init) => {
    calls.push({ input, init });
    return responder(calls[calls.length - 1], calls.length - 1);
  };
  return { calls, fetchImpl };
}

const VALID_ID = '6f1c2a90-1b2c-4d3e-8f4a-9b0c1d2e3f4a';
const SHARE = { status: 'created', path: '/r/AAAAAAAAAAAAAAAAAAAAAA', expiresAt: '2026-12-10T08:30:09.123Z' } as const;

function validResponse(): AuditResponse {
  // The fixture builder types `source` as the full contract union; the built
  // value is 'psi' here, which is exactly what the wire contract requires.
  const audit = completeSnapshot() as AuditResponse['audit'];
  return {
    audit,
    cache: 'miss',
    share: { status: 'not_requested' },
    ai: { status: 'not_requested' },
  };
}

test('sends one same-origin JSON POST with only the opted-in fields', async () => {
  for (const share of [false, true]) {
    const { calls, fetchImpl } = fakeFetch(() => jsonResponse({
      ...validResponse(), ...(share ? { share: SHARE } : {}),
    }));
    const result = await requestAudit({ url: 'https://fixture-site.dev/page', share }, fetchImpl);

    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    const call = calls[0];
    assert.equal(call.input, '/api/audits');
    assert.equal(call.init?.method, 'POST');
    const headers = new Headers(call.init?.headers);
    assert.equal(headers.get('content-type'), 'application/json');
    assert.equal(headers.has('origin'), false, 'the browser generates Origin');
    assert.equal(call.init?.mode, 'same-origin');
    assert.equal(call.init?.redirect, 'error');
    assert.equal(call.init?.credentials, 'same-origin');
    assert.deepEqual(JSON.parse(String(call.init?.body)), share
      ? { url: 'https://fixture-site.dev/page', share: true }
      : { url: 'https://fixture-site.dev/page' });
  }
});

test('passes an injected signal through to the transport', async () => {
  const controller = new AbortController();
  const { calls, fetchImpl } = fakeFetch(() => jsonResponse(validResponse()));
  await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl, controller.signal);
  assert.equal(calls[0].init?.signal, controller.signal);
});

test('a stalled audit aborts at the client deadline and permits a new manual request', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const delayed = Promise.withResolvers<Response>();
  const { calls, fetchImpl } = fakeFetch((_call, index) => index === 0 ? delayed.promise : jsonResponse(validResponse()));
  const input = { url: 'https://fixture-site.dev', share: false };
  const first = requestAuditWithDeadline(input, fetchImpl, new AbortController().signal);
  t.mock.timers.tick(CLIENT_AUDIT_DEADLINE_MS - 1);
  assert.equal(calls[0].init?.signal?.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(calls[0].init?.signal?.aborted, true);
  assert.deepEqual(await first, {
    ok: false, failure: { code: 'CLIENT_TIMEOUT', message: FAILURE_COPY.CLIENT_TIMEOUT },
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(await requestAuditWithDeadline(input, fetchImpl, new AbortController().signal), {
    ok: true, body: validResponse(),
  });
  delayed.resolve(jsonResponse(validResponse()));
  t.mock.timers.tick(CLIENT_AUDIT_DEADLINE_MS);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].init?.signal?.aborted, false, 'cleared the timer after success');
});

test('client deadline also covers a stalled response stream', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let transport: AbortSignal | null | undefined;
  const started = Promise.withResolvers<void>();
  const pending = requestAuditWithDeadline({ url: 'fixture-site.dev', share: false }, async (_url, init) => {
    transport = init?.signal;
    const body = new ReadableStream({
      pull() { started.resolve(); },
      start(controller) {
        transport?.addEventListener('abort', () => controller.error(transport?.reason), { once: true });
      },
    }, { highWaterMark: 0 });
    return new Response(body, { headers: { 'content-type': 'application/json' } });
  }, new AbortController().signal);
  await started.promise;
  t.mock.timers.tick(CLIENT_AUDIT_DEADLINE_MS);
  assert.equal(transport?.aborted, true);
  const result = await pending;
  assert.ok(!result.ok);
  assert.equal(result.failure.code, 'CLIENT_TIMEOUT');
});

test('navigation aborts transport and an already abandoned request does not start', async () => {
  const navigation = new AbortController();
  const { calls, fetchImpl } = fakeFetch(() => new Promise(() => {}));
  const input = { url: 'fixture-site.dev', share: false };
  const pending = requestAuditWithDeadline(input, fetchImpl, navigation.signal);
  navigation.abort();
  assert.equal(calls[0].init?.signal?.aborted, true);
  const result = await pending;
  assert.ok(!result.ok);
  assert.equal(result.failure.code, 'NETWORK_UNAVAILABLE');
  await requestAuditWithDeadline(input, fetchImpl, navigation.signal);
  assert.equal(calls.length, 1);
});

test('returns the parsed body for a well-formed success response', async () => {
  const body = validResponse();
  const { fetchImpl } = fakeFetch(() => jsonResponse(body, { headers: { 'cache-control': 'no-store' } }));
  const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
  assert.deepEqual(result, { ok: true, body });
});

test('maps a documented API error body to its code, message, request id and Retry-After', async () => {
  const { fetchImpl } = fakeFetch(() => jsonResponse(
    { error: { code: 'RATE_LIMITED', message: 'The audit limit has been reached. Try again later.', requestId: VALID_ID } },
    { status: 429, headers: { 'retry-after': '90' } },
  ));
  const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
  assert.ok(!result.ok);
  if (!result.ok) {
    assert.equal(result.failure.code, 'RATE_LIMITED');
    assert.equal(result.failure.message, 'The audit limit has been reached. Try again later.');
    assert.equal(result.failure.requestId, VALID_ID);
    assert.equal(result.failure.retryAfterSeconds, 90);
  }
});

test('falls back to SitePulse copy when the error body is missing or malformed', async () => {
  for (const payload of [null, 'nope', { error: null }, { error: { code: 'NOT_A_REAL_CODE' } },
    { error: { code: 'CLIENT_TIMEOUT' } }, {}]) {
    const { fetchImpl } = fakeFetch(() => jsonResponse(payload, { status: 502 }));
    const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
    assert.ok(!result.ok);
    if (!result.ok) {
      assert.equal(result.failure.code, 'INTERNAL_ERROR');
      assert.equal(result.failure.message, FAILURE_COPY.INTERNAL_ERROR);
      assert.equal(result.failure.retryAfterSeconds, undefined);
      assert.equal(result.failure.requestId, undefined);
    }
  }
});

test('keeps a known code from the body but uses fallback copy when the message is empty', async () => {
  const { fetchImpl } = fakeFetch(() => jsonResponse(
    { error: { code: 'UPSTREAM_TIMEOUT', message: '', requestId: 'req-2' } },
    { status: 504, headers: { 'retry-after': '12' } },
  ));
  const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
  assert.ok(!result.ok);
  if (!result.ok) {
    assert.equal(result.failure.code, 'UPSTREAM_TIMEOUT');
    assert.equal(result.failure.message, FAILURE_COPY.UPSTREAM_TIMEOUT);
    assert.equal(result.failure.retryAfterSeconds, undefined, '504 has no documented Retry-After');
  }
});

test('ignores a malformed Retry-After header', async () => {
  for (const raw of ['abc', '0', '-5', '2.5', '', '1e2', '+12', '0x10']) {
    const { fetchImpl } = fakeFetch(() => jsonResponse(
      { error: { code: 'RATE_LIMITED', message: 'Limited.', requestId: 'req-3' } },
      { status: 429, headers: { 'retry-after': raw } },
    ));
    const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
    assert.ok(!result.ok);
    if (!result.ok) assert.equal(result.failure.retryAfterSeconds, undefined, `Retry-After: ${raw}`);
  }
});

test('treats an unparseable success body as an internal failure, not a report', async () => {
  const { fetchImpl } = fakeFetch(() => new Response('<html>gateway</html>', {
    status: 200,
    headers: { 'content-type': 'text/html' },
  }));
  const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
  assert.ok(!result.ok);
  if (!result.ok) {
    assert.equal(result.failure.code, 'INTERNAL_ERROR');
    assert.equal(result.failure.message, FAILURE_COPY.INTERNAL_ERROR);
  }
});

test('rejects success bodies that do not carry a well-formed audit snapshot', async () => {
  for (const body of [
    {},
    { audit: null, cache: 'miss', share: {}, ai: {} },
    { audit: { schemaVersion: 2 }, cache: 'miss', share: {}, ai: {} },
    { audit: { schemaVersion: 1, status: 'complete' }, cache: 'miss', share: {}, ai: {} },
  ]) {
    const { fetchImpl } = fakeFetch(() => jsonResponse(body));
    const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
    assert.ok(!result.ok, JSON.stringify(body));
    if (!result.ok) assert.equal(result.failure.code, 'INTERNAL_ERROR');
  }
});

test('maps a network-level failure to the honest offline copy', async () => {
  const { fetchImpl } = fakeFetch(() => {
    throw new TypeError('Failed to fetch');
  });
  const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
  assert.ok(!result.ok);
  if (!result.ok) {
    assert.equal(result.failure.code, 'NETWORK_UNAVAILABLE');
    assert.match(result.failure.message, /could not reach the audit service/);
    assert.equal(result.failure.requestId, undefined);
  }
});

test('never retries: every path resolves with exactly one fetch call', async () => {
  for (const responder of [
    () => jsonResponse(validResponse()),
    () => jsonResponse({ error: { code: 'PSI_UNAVAILABLE', message: 'x', requestId: 'r' } }, { status: 503 }),
    () => { throw new TypeError('network down'); },
  ]) {
    const { calls, fetchImpl } = fakeFetch(responder);
    const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
    assert.ok(calls.length === 1, 'requestAudit must not retry billable requests');
    assert.ok(result.ok !== undefined);
  }
});


test('uses local error copy and never renders response text or non-correlation values', async () => {
  for (const code of ['RATE_LIMITED', 'unknown', 'NETWORK_UNAVAILABLE']) {
    const sensitiveText = 'synthetic confidential URL and upstream detail';
    const { fetchImpl } = fakeFetch(() => jsonResponse(
      { error: { code, message: sensitiveText, requestId: sensitiveText } },
      { status: 429, headers: { 'retry-after': '90' } },
    ));
    const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
    assert.ok(!result.ok);
    assert.equal(result.failure.code, code === 'RATE_LIMITED' ? code : 'INTERNAL_ERROR');
    assert.equal(result.failure.message, FAILURE_COPY[result.failure.code]);
    assert.equal(result.failure.requestId, undefined);
    assert.equal(result.failure.retryAfterSeconds, code === 'RATE_LIMITED' ? 90 : undefined);
  }
});

test('rejects malformed nested data and non-live responses before rendering', async () => {
  const { audit, ...envelope } = validResponse();
  for (const invalidAudit of [
    { ...audit, source: 'demo' },
    { ...audit, target: { ...audit.target, submittedOrigin: 'https://other-site.dev' } },
    { ...audit, target: { ...audit.target, auditedOrigin: audit.target.auditedOrigin + '/private' } },
    { ...audit, observedAt: 'invalid date' },
    { ...audit, categories: {} },
    { ...audit, lab: { ...audit.lab, cls: { status: 'available', value: -1 } } },
    { ...audit, security: { https: null } },
    { ...audit, health: { ...audit.health, coveragePercent: 35 } },
    { ...audit, recommendations: [{ signalId: 'image-alt', priority: 'high', title: 'Unvetted text' }] },
  ]) {
    const { fetchImpl } = fakeFetch(() => jsonResponse({ ...envelope, audit: invalidAudit }));
    const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
    assert.ok(!result.ok);
    assert.equal(result.failure.code, 'INTERNAL_ERROR');
  }
});

test('keeps complete and partial scores from the canonical snapshot and rejects a partial cache hit', async () => {
  const audit = partialSnapshot() as AuditResponse['audit'];
  for (const cache of ['miss', 'hit'] as const) {
    const body = { ...validResponse(), audit, cache };
    const { fetchImpl } = fakeFetch(() => jsonResponse(body));
    const result = await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl);
    assert.deepEqual(result, cache === 'miss'
      ? { ok: true, body }
      : { ok: false, failure: { code: 'INTERNAL_ERROR', message: FAILURE_COPY.INTERNAL_ERROR } });
  }
});

test('validates share consent, canonical identifier, expiration and unavailable reason', async () => {
  const cases = [
    { optedIn: false, share: SHARE, ok: false },
    { optedIn: true, share: SHARE, ok: true },
    { optedIn: true, share: { ...SHARE, path: '/r/AAAAAAAAAAAAAAAAAAAAAB' }, ok: false },
    { optedIn: true, share: { ...SHARE, expiresAt: 'tomorrow' }, ok: false },
    { optedIn: true, share: { status: 'unavailable', reason: 'other' }, ok: false },
    { optedIn: true, share: { status: 'unavailable', reason: 'store_unavailable' }, ok: true },
  ];
  for (const { optedIn, share, ok } of cases) {
    const { fetchImpl } = fakeFetch(() => jsonResponse({ ...validResponse(), share }));
    const result = await requestAudit({ url: 'https://fixture-site.dev', share: optedIn }, fetchImpl);
    assert.equal(result.ok, ok, JSON.stringify({ optedIn, share }));
  }
});

test('rejects oversized, non-JSON and unexpected successful HTTP responses', async () => {
  for (const response of [
    jsonResponse({ ...validResponse(), large: 'x'.repeat(37 * 1024) }),
    new Response(JSON.stringify(validResponse()), { headers: { 'content-type': 'text/plain' } }),
    jsonResponse(validResponse(), { status: 201 }),
    jsonResponse({ ...validResponse(), ai: { status: 'available', suggestions: [] } }),
  ]) {
    const { fetchImpl } = fakeFetch(() => response);
    assert.equal((await requestAudit({ url: 'https://fixture-site.dev', share: false }, fetchImpl)).ok, false);
  }
});
