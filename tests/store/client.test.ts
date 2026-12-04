import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createRestExecutor, REDIS_DEADLINE_MS, StoreError } from '../../src/lib/server/store';
import { MAX_REDIS_RESPONSE_BYTES, MAX_SNAPSHOT_BYTES } from '../../src/lib/server/store/client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const OPTIONS = {
  restUrl: 'https://store-test.invalid',
  restToken: 'offline-store-token',
  fetchImpl: undefined as unknown as typeof fetch,
};

test('sends the command as a JSON array with Bearer auth and decodes result', async () => {
  let seenUrl: URL | undefined;
  let seenInit: RequestInit | undefined;
  const executor = createRestExecutor({
    ...OPTIONS,
    fetchImpl: async (url, init) => {
      seenUrl = new URL(String(url));
      seenInit = init;
      return jsonResponse({ result: 'OK' });
    },
  });
  const result = await executor(['SET', 'key', 'value']);
  assert.equal(result, 'OK');
  assert.equal(seenUrl?.protocol, 'https:');
  assert.equal(seenUrl?.pathname, '/');
  assert.equal((seenInit?.method), 'POST');
  assert.equal(new Headers(seenInit?.headers).get('Authorization'), 'Bearer offline-store-token');
  assert.deepEqual(JSON.parse(String(seenInit?.body)), ['SET', 'key', 'value']);
  assert.equal(seenInit?.redirect, 'error');
  assert.equal(seenInit?.cache, 'no-store');
});

test('passes through null results and array results', async () => {
  const executor = createRestExecutor({
    ...OPTIONS,
    fetchImpl: async () => jsonResponse({ result: null }),
  });
  assert.equal(await executor(['GET', 'missing']), null);
  const arrayExecutor = createRestExecutor({
    ...OPTIONS,
    fetchImpl: async () => jsonResponse({ result: [0, 'token'] }),
  });
  assert.deepEqual(await arrayExecutor(['EVAL', 'script', 1, 'k']), [0, 'token']);
});

test('reads a maximum snapshot envelope and cancels oversized chunked responses', async () => {
  const snapshot = '\u0001'.repeat(MAX_SNAPSHOT_BYTES);
  const allowed = createRestExecutor({ ...OPTIONS, fetchImpl: async () => jsonResponse({ result: [1, snapshot] }) });
  assert.deepEqual(await allowed(['GET', 'k']), [1, snapshot]);

  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(MAX_REDIS_RESPONSE_BYTES));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() { cancelled = true; },
  });
  const oversized = createRestExecutor({
    ...OPTIONS, fetchImpl: async () => new Response(body, { headers: { 'content-encoding': 'gzip' } }),
  });
  await assert.rejects(oversized(['GET', 'k']), { kind: 'unavailable', message: /size limit/ });
  assert.equal(cancelled, true);
});

test('maps HTTP failures, provider errors and malformed bodies to typed unavailable errors', async () => {
  const cases: Array<[Response, string]> = [
    [jsonResponse({ error: 'ERR wrong number of arguments' }), 'command error'],
    [jsonResponse({ error: 'WRONGPASS invalid password' }, 401), 'auth failure'],
    [new Response('Gateway Timeout', { status: 504 }), 'gateway'],
    [new Response('not json', { status: 200 }), 'malformed body'],
    [jsonResponse({ unexpected: true }), 'missing result field'],
  ];
  for (const [response, label] of cases) {
    const executor = createRestExecutor({ ...OPTIONS, fetchImpl: async () => response });
    await assert.rejects(executor(['GET', 'k']), (error: unknown) => {
      assert.ok(error instanceof StoreError);
      assert.equal(error.kind, 'unavailable');
      assert.doesNotMatch(error.message, /WRONGPASS|wrong number|Gateway/);
      return true;
    }, label);
  }
});

test('wraps transport failures without leaking error text', async () => {
  const executor = createRestExecutor({
    ...OPTIONS,
    fetchImpl: async () => {
      throw new Error('synthetic connect failure https://secret.example');
    },
  });
  await assert.rejects(executor(['GET', 'k']), (error: unknown) => {
    assert.ok(error instanceof StoreError);
    assert.equal(error.kind, 'unavailable');
    assert.doesNotMatch(error.message, /secret\.example|synthetic/);
    return true;
  });
});

test('aborts requests that exceed the per-operation deadline', async () => {
  const executor = createRestExecutor({
    ...OPTIONS,
    deadlineMs: 20,
    fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    }),
  });
  await assert.rejects(executor(['GET', 'k']), (error: unknown) => {
    assert.ok(error instanceof StoreError);
    assert.equal(error.kind, 'timeout');
    return true;
  });
});

test('rejects invalid REST configuration up front', () => {
  assert.throws(() => createRestExecutor({ ...OPTIONS, restUrl: 'http://store-test.invalid' }),
    (error: unknown) => error instanceof StoreError && error.kind === 'invalid_configuration');
  assert.throws(() => createRestExecutor({ ...OPTIONS, restUrl: 'https://store-test.invalid/prefix' }),
    (error: unknown) => error instanceof StoreError && error.kind === 'invalid_configuration');
  assert.throws(() => createRestExecutor({ ...OPTIONS, restUrl: 'not a url' }),
    (error: unknown) => error instanceof StoreError && error.kind === 'invalid_configuration');
  assert.equal(REDIS_DEADLINE_MS, 2_000);
});
