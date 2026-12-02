import assert from 'node:assert/strict';
import { once } from 'node:events';
import https from 'node:https';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';
import { gzipSync } from 'node:zlib';

import { preflightPsiTarget, PsiError, runPsiAudit, type PsiErrorKind } from '../../src/lib/server/psi';
import type { PsiRequest } from '../../src/lib/server/psi/transport';
import { parseAuditTarget, type TargetResolver } from '../../src/lib/server/target';
import complete from './fixtures/complete.json';
import partial from './fixtures/partial.json';

const API_KEY = 'offline-psi-test-key';
const SUBMITTED = 'https://fixture-site.dev/guide';
const MAX_BODY_BYTES = 5 * 1024 * 1024;
type Target = Parameters<typeof runPsiAudit>[0];
type Options = NonNullable<Parameters<typeof runPsiAudit>[1]>;
type Response = Awaited<ReturnType<PsiRequest>>;

let target: Target;
const originalKey = process.env.PSI_API_KEY;

function restoreKey(value: string | undefined) {
  if (value === undefined) delete process.env.PSI_API_KEY;
  else process.env.PSI_API_KEY = value;
}

function publicResolver(): TargetResolver {
  return {
    resolve4: async () => ['8.8.8.8'],
    resolve6: async () => [],
    cancel() {},
  };
}

before(async () => {
  process.env.PSI_API_KEY = API_KEY;
  const validated = await preflightPsiTarget(SUBMITTED, publicResolver);
  assert.ok(validated.ok);
  target = validated.value;
});

after(() => restoreKey(originalKey));

function jsonResponse(payload: unknown, statusCode = 200): Response {
  return {
    statusCode,
    headers: {},
    body: Readable.from([Buffer.from(JSON.stringify(payload))]),
  };
}

function audit(response: Response, options: Options = {}) {
  return runPsiAudit(target, {
    request: async () => response,
    createFinalResolver: publicResolver,
    ...options,
  });
}

function hasError(kind: PsiErrorKind, code: PsiError['code']) {
  return (error: unknown) => {
    assert.ok(error instanceof PsiError);
    assert.equal(error.kind, kind);
    assert.equal(error.code, code);
    assert.equal(error.cause, undefined);
    assert.doesNotMatch(String(error), /fixture-site|offline-psi-test-key|synthetic/);
    return true;
  };
}

test('requests mobile PSI once through native HTTPS and returns only the normalized allowlist', async (t) => {
  const checkedHosts: string[] = [];
  const get = t.mock.method(https, 'get', (
    endpoint: URL,
    options: Parameters<PsiRequest>[1],
    callback: (response: Response['body'] & Pick<Response, 'statusCode' | 'headers'>) => void,
  ) => {
    assert.equal(endpoint.origin, 'https://pagespeedonline.googleapis.com');
    assert.equal(endpoint.pathname, '/pagespeedonline/v5/runPagespeed');
    assert.deepEqual([...endpoint.searchParams.entries()], [
      ['url', SUBMITTED],
      ['strategy', 'MOBILE'],
      ['locale', 'en'],
      ['category', 'PERFORMANCE'],
      ['category', 'ACCESSIBILITY'],
      ['category', 'SEO'],
      ['category', 'BEST_PRACTICES'],
    ]);
    assert.deepEqual(options.headers, {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip',
      'X-Goog-Api-Key': API_KEY,
    });
    assert.equal(options.signal?.aborted, false);
    const result = jsonResponse(complete);
    callback(Object.assign(result.body, { statusCode: result.statusCode, headers: result.headers }));
    return result.body;
  });

  const result = await runPsiAudit(target, {
    createFinalResolver: () => ({
      ...publicResolver(),
      resolve4: async (host) => {
        checkedHosts.push(host);
        return ['8.8.8.8'];
      },
    }),
  });
  assert.equal(get.mock.callCount(), 1);
  assert.deepEqual(checkedHosts, ['www.fixture-site.dev']);
  assert.deepEqual(result, {
    source: 'psi',
    strategy: 'mobile',
    status: 'complete',
    target: {
      submittedOrigin: 'https://fixture-site.dev',
      auditedOrigin: 'https://www.fixture-site.dev',
    },
    observedAt: '2026-11-10T08:30:09.123Z',
    lighthouseVersion: '13.2.0',
    rawCategories: {
      performance: { status: 'available', value: 0.834 },
      accessibility: { status: 'available', value: 0.91 },
      seo: { status: 'available', value: 1 },
      bestPractices: { status: 'available', value: 0.72 },
    },
    lab: {
      lcpMs: { status: 'available', value: 2114.25 },
      cls: { status: 'available', value: 0 },
      tbtMs: { status: 'available', value: 0 },
    },
    security: { https: { status: 'pass' }, strongHsts: { status: 'needs_attention' } },
    signals: {
      'largest-contentful-paint': 0.83,
      'total-blocking-time': 1,
      'cumulative-layout-shift': 1,
      'image-alt': 0,
      'color-contrast': 1,
      'document-title': 1,
      'meta-description': 0,
    },
  });
});

test('preserves zero and marks missing or invalid measurements in a partial response', async () => {
  const result = await audit(jsonResponse(partial));
  assert.equal(result.status, 'partial');
  assert.equal(result.observedAt, '2026-11-10T08:30:10.000Z');
  assert.equal(result.target.auditedOrigin, 'http://fixture-site.dev');
  assert.deepEqual(result.rawCategories, {
    performance: { status: 'available', value: 0 },
    accessibility: { status: 'unavailable', reason: 'invalid_data' },
    seo: { status: 'unavailable', reason: 'not_reported' },
    bestPractices: { status: 'unavailable', reason: 'not_reported' },
  });
  assert.deepEqual(result.lab, {
    lcpMs: { status: 'unavailable', reason: 'invalid_data' },
    cls: { status: 'unavailable', reason: 'invalid_data' },
    tbtMs: { status: 'unavailable', reason: 'not_reported' },
  });
  assert.deepEqual(result.security, {
    https: { status: 'needs_attention' },
    strongHsts: { status: 'unavailable', reason: 'not_applicable' },
  });
  assert.deepEqual(result.signals, {});
});

test('keeps category coverage independent from missing or malformed audits', async () => {
  for (const [audits, reason] of [[undefined, 'not_reported'], [[], 'invalid_data']] as const) {
    const result = await audit(jsonResponse({
      lighthouseResult: { ...complete.lighthouseResult, audits },
    }));
    assert.equal(result.status, 'complete');
    assert.deepEqual(result.lab, {
      lcpMs: { status: 'unavailable', reason },
      cls: { status: 'unavailable', reason },
      tbtMs: { status: 'unavailable', reason },
    });
    assert.deepEqual(result.security, {
      https: { status: 'unavailable', reason },
      strongHsts: { status: 'unavailable', reason },
    });
  }
});

test('validates numeric measurement bounds, recognized modes and security scores', async () => {
  const result = await audit(jsonResponse({
    lighthouseResult: {
      ...complete.lighthouseResult,
      categories: {
        performance: { score: 1 },
        accessibility: { score: -0.01 },
        seo: { score: 1.01 },
        'best-practices': [],
      },
      audits: {
        'largest-contentful-paint': { numericValue: -1, numericUnit: 'millisecond' },
        'total-blocking-time': { scoreDisplayMode: 'notApplicable', numericValue: 0 },
        'cumulative-layout-shift': { numericValue: '0', numericUnit: 'unitless' },
        'image-alt': { scoreDisplayMode: 'informative', score: 0 },
        'is-on-https': { scoreDisplayMode: 'informative', score: 1 },
        'has-hsts': { scoreDisplayMode: 'binary', score: 0.5 },
      },
    },
  }));
  for (const metric of [result.rawCategories.accessibility, result.rawCategories.seo,
    result.rawCategories.bestPractices, result.lab.lcpMs, result.lab.cls,
    result.security.https, result.security.strongHsts]) {
    assert.deepEqual(metric, { status: 'unavailable', reason: 'invalid_data' });
  }
  assert.deepEqual(result.lab.tbtMs, { status: 'unavailable', reason: 'not_applicable' });
  assert.deepEqual(result.signals, {});
});

test('rejects malformed JSON, malformed metadata and responses with zero usable categories', async () => {
  const data = complete.lighthouseResult;
  const malformed = [
    jsonResponse([]),
    jsonResponse({ lighthouseResult: [] }),
    jsonResponse({ lighthouseResult: { ...data, lighthouseVersion: 'synthetic link' } }),
    jsonResponse({ lighthouseResult: { ...data, fetchTime: '2026-02-29T08:30:09Z' } }),
    jsonResponse({ lighthouseResult: { ...data, categories: undefined } }),
    jsonResponse({ lighthouseResult: { ...data, categories: { performance: { score: 12 } } } }),
    { statusCode: 200, headers: {}, body: Readable.from([Buffer.from('{"synthetic"')]) },
    { statusCode: 200, headers: {}, body: Readable.from([Buffer.from([0xc3, 0x28])]) },
  ];
  for (const response of malformed) {
    await assert.rejects(audit(response), hasError('invalid_response', 'AUDIT_FAILED'));
  }
});

test('rejects a Lighthouse runtime error without propagating provider text', async () => {
  const response = jsonResponse({
    lighthouseResult: {
      ...complete.lighthouseResult,
      runtimeError: { code: 'ERRORED_DOCUMENT_REQUEST', message: 'synthetic' },
    },
  });
  await assert.rejects(audit(response), hasError('lighthouse_runtime_error', 'AUDIT_FAILED'));
});

test('rejects redirects with one request and closes the response body', async () => {
  const response = jsonResponse({}, 302);
  response.headers.location = 'https://fixture-site.dev/other-path';
  let calls = 0;
  await assert.rejects(audit(response, {
    request: async () => {
      calls++;
      return response;
    },
  }), hasError('unexpected_status', 'AUDIT_FAILED'));
  assert.equal(calls, 1);
  assert.ok(response.body.destroyed);
});

test('maps quota responses, rejected keys, and upstream failures to safe typed errors', async () => {
  const cases = [
    [429, {}, 'quota_exceeded'],
    [403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } }, 'quota_exceeded'],
    [400, { error: { details: [{ reason: 'API_KEY_INVALID', metadata: { key: API_KEY } }] } },
      'credentials_rejected'],
    [401, {}, 'credentials_rejected'],
    [403, {}, 'provider_unavailable'],
    [503, {}, 'provider_unavailable'],
  ] as const;
  for (const [status, body, kind] of cases) {
    await assert.rejects(audit(jsonResponse(body, status)), hasError(kind, 'PSI_UNAVAILABLE'));
  }
  await assert.rejects(runPsiAudit(target, {
    request: async () => { throw new Error(`synthetic network failure ${API_KEY}`); },
  }), hasError('provider_unavailable', 'PSI_UNAVAILABLE'));
});

test('bounds the decoded body including compressed and chunked responses', async () => {
  const body = Buffer.from(JSON.stringify(complete));
  const padded = Buffer.alloc(MAX_BODY_BYTES, ' ');
  body.copy(padded);
  const compressed = gzipSync(padded);
  assert.notEqual(compressed.length, padded.length);
  assert.equal((await audit({
    statusCode: 200,
    headers: { 'content-encoding': 'gzip' },
    body: Readable.from([compressed]),
  })).status, 'complete');

  for (const [encoding, chunks] of [
    ['gzip', [gzipSync(Buffer.concat([padded, Buffer.from(' ')]))]],
    ['identity', [padded, Buffer.from(' ')]],
  ] as const) {
    const stream = Readable.from(chunks);
    await assert.rejects(audit({
      statusCode: 200,
      headers: { 'content-encoding': encoding, 'content-length': '1' },
      body: stream,
    }), hasError('response_too_large', 'AUDIT_FAILED'));
    assert.ok(stream.destroyed);
  }

  await assert.rejects(audit({
    statusCode: 200,
    headers: { 'content-encoding': 'gzip' },
    body: Readable.from([Buffer.from('synthetic corrupt gzip')]),
  }), hasError('invalid_response', 'AUDIT_FAILED'));
});

test('aborts a pending request at the 75-second PSI deadline', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let activeSignal: AbortSignal | undefined;
  const result = runPsiAudit(target, {
    request: async (_endpoint, { signal }) => new Promise((_resolve, reject) => {
      assert.ok(signal);
      activeSignal = signal;
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  });

  t.mock.timers.tick(74_999);
  assert.equal(activeSignal?.aborted, false);
  t.mock.timers.tick(1);
  await assert.rejects(result, hasError('timeout', 'UPSTREAM_TIMEOUT'));
  assert.equal(activeSignal?.aborted, true);
});

test('aborts a stalled response body when the PSI deadline expires', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const body = new Readable({ read() {} });
  const started = once(body, 'resume');
  const result = audit({ statusCode: 200, headers: {}, body });
  await started;
  t.mock.timers.tick(75_000);
  await assert.rejects(result, hasError('timeout', 'UPSTREAM_TIMEOUT'));
  assert.ok(body.destroyed);
});

test('handles cancellation before request, with an active body, and during final DNS', async () => {
  const preAborted = AbortSignal.abort(new Error(API_KEY));
  await assert.rejects(runPsiAudit(target, {
    signal: preAborted,
    request: async () => assert.fail('pre-aborted audit made an HTTPS request'),
  }), hasError('cancelled', null));

  const bodyController = new AbortController();
  const body = new Readable({ read() {} });
  const bodyStarted = once(body, 'resume');
  const withBody = audit({ statusCode: 200, headers: {}, body }, { signal: bodyController.signal });
  await bodyStarted;
  bodyController.abort(new Error(API_KEY));
  await assert.rejects(withBody, hasError('cancelled', null));
  assert.ok(body.destroyed);

  const dnsController = new AbortController();
  const { promise: dnsStarted, resolve: startDns } = Promise.withResolvers<void>();
  const { promise: address, reject: cancelDns } = Promise.withResolvers<string[]>();
  const withDns = audit(jsonResponse(complete), {
    signal: dnsController.signal,
    createFinalResolver: () => ({
      ...publicResolver(),
      resolve4: () => {
        startDns();
        return address;
      },
      cancel: () => cancelDns(new Error('synthetic')),
    }),
  });
  await dnsStarted;
  dnsController.abort();
  await assert.rejects(withDns, hasError('cancelled', null));
});

test('rejects an unsafe secondary final URL and rejects results with no final URL', async () => {
  const { mainDocumentUrl, finalUrl, finalDisplayedUrl, ...lighthouse } = complete.lighthouseResult;
  const missing = jsonResponse({ lighthouseResult: lighthouse });
  await assert.rejects(audit(missing), hasError('missing_final_target', 'AUDIT_FAILED'));

  const accepted = jsonResponse({ lighthouseResult: { ...lighthouse, finalDisplayedUrl } });
  assert.equal((await audit(accepted)).target.auditedOrigin, 'https://www.fixture-site.dev');

  for (const finalField of [null, 'http://127.0.0.1/', 'https://fixture-site.dev:444/']) {
    const unsafe = jsonResponse({
      lighthouseResult: { ...lighthouse, mainDocumentUrl, finalUrl, finalDisplayedUrl: finalField },
    });
    await assert.rejects(audit(unsafe), hasError('unsafe_final_target', 'FINAL_TARGET_REJECTED'));
  }
});

test('rejects the result when a secondary final hostname resolves to a non-public address', async () => {
  const response = jsonResponse({
    lighthouseResult: {
      ...complete.lighthouseResult,
      finalDisplayedUrl: 'https://secondary-fixture.dev/',
    },
  });
  await assert.rejects(audit(response, {
    createFinalResolver: () => ({
      ...publicResolver(),
      resolve4: async (host) => [host === 'secondary-fixture.dev' ? '10.0.0.1' : '8.8.8.8'],
    }),
  }), hasError('unsafe_final_target', 'FINAL_TARGET_REJECTED'));
});

test('preflight fails closed on unsafe and unverified submitted targets', async () => {
  assert.deepEqual(await preflightPsiTarget('http://127.0.0.1/', () => {
    assert.fail('prohibited input reached the resolver');
  }), { ok: false, code: 'TARGET_NOT_PUBLIC' });
  assert.deepEqual(await preflightPsiTarget(SUBMITTED, () => ({
    ...publicResolver(),
    resolve4: async () => [],
  })), { ok: false, code: 'TARGET_UNVERIFIABLE' });

  const parsed = parseAuditTarget(SUBMITTED);
  assert.ok(parsed.ok);
  const request: PsiRequest = async () => assert.fail('unverified target made an HTTPS request');
  for (const unverified of [parsed.value, { ...target, url: 'https://different-fixture.dev/' }]) {
    await assert.rejects(runPsiAudit(unverified as Target, { request }),
      hasError('unvalidated_target', 'INTERNAL_ERROR'));
  }
});

test('rejects missing credentials before outbound I/O', async (t) => {
  const request: PsiRequest = async () => assert.fail('missing credentials made an HTTPS request');
  t.after(() => restoreKey(API_KEY));
  for (const key of [undefined, '  ']) {
    restoreKey(key);
    await assert.rejects(runPsiAudit(target, { request }),
      hasError('missing_credentials', 'DEPENDENCY_UNAVAILABLE'));
  }
});
