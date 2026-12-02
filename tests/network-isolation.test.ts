import assert from 'node:assert/strict';
import { test } from 'node:test';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import dnsPromises from 'node:dns/promises';

import { preflightPsiTarget, PsiError, runPsiAudit } from '../src/lib/server/psi';
import { fetchPsiPayload } from '../src/lib/server/psi/transport';

// Regression coverage for tests/bootstrap.mjs: any outbound connection from an
// offline unit test must fail loudly instead of silently leaving the machine.
// See the WP03.1 report: a fragile named-export mock once let a real PSI
// request reach Google during a supposedly offline test run.

test('the network guard is active in this test process', () => {
  assert.throws(() => https.get('https://pagespeedonline.googleapis.com/'), guardError('node:https.get'));
});

test('raw socket and HTTP(S) entry points fail closed', () => {
  const attempts: Array<[string, unknown, string, unknown[]]> = [
    ['node:https', https, 'get', ['https://fixture-site.dev/']],
    ['node:https', https, 'request', ['https://fixture-site.dev/']],
    ['node:http', http, 'get', ['http://fixture-site.dev/']],
    ['node:http', http, 'request', [{ host: 'fixture-site.dev' }]],
    ['node:net', net, 'connect', [{ host: 'fixture-site.dev', port: 443 }]],
    ['node:net', net, 'createConnection', [{ host: 'fixture-site.dev', port: 443 }]],
    ['node:tls', tls, 'connect', [{ host: 'fixture-site.dev', port: 443 }]],
  ];
  for (const [ownerName, owner, method, args] of attempts) {
    assert.throws(() => (owner as Record<string, (...a: unknown[]) => unknown>)[method](...args),
      guardError(`${ownerName}.${method}`));
  }
});

test('DNS resolution fails closed, including Resolver instances', () => {
  const attempts: Array<[string, unknown, string]> = [
    ['node:dns', dns, 'lookup'],
    ['node:dns', dns, 'resolve4'],
    ['node:dns/promises', dnsPromises, 'lookup'],
    ['node:dns/promises', dnsPromises, 'resolve6'],
  ];
  for (const [ownerName, owner, method] of attempts) {
    assert.throws(() => (owner as Record<string, (...a: unknown[]) => unknown>)[method]('fixture-site.dev'),
      guardError(`${ownerName}.${method}`));
  }
  const resolver = new dnsPromises.Resolver();
  assert.throws(() => resolver.resolve4('fixture-site.dev'), guardError('node:dns Resolver.resolve4'));
  assert.throws(() => resolver.resolve6('fixture-site.dev'), guardError('node:dns Resolver.resolve6'));
});

test('fetch is guarded', () => {
  assert.throws(() => globalThis.fetch('https://pagespeedonline.googleapis.com/'), guardError('globalThis.fetch'));
});

test('the default PSI transport fails closed instead of dialing out', async (t) => {
  const originalKey = process.env.PSI_API_KEY;
  process.env.PSI_API_KEY = 'offline-psi-test-key';
  t.after(() => restoreKey(originalKey));

  const preflight = await preflightPsiTarget('https://fixture-site.dev/', publicResolver);
  assert.ok(preflight.ok);
  const target = preflight.value;

  // No `request` injected: the production default would normally reach Google.
  await assert.rejects(runPsiAudit(target), (error: unknown) => {
    assert.ok(error instanceof PsiError);
    assert.equal(error.kind, 'provider_unavailable');
    assert.equal(error.code, 'PSI_UNAVAILABLE');
    return true;
  });
  await assert.rejects(fetchPsiPayload('https://fixture-site.dev/', 'offline-psi-test-key'),
    (error: unknown) => {
      assert.ok(error instanceof PsiError);
      assert.equal(error.kind, 'provider_unavailable');
      return true;
    });
});

function guardError(entryPoint: string) {
  return (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /offline tests forbid network access/i);
    assert.match(error.message, new RegExp(escapeRegExp(entryPoint)));
    return true;
  };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function publicResolver() {
  return {
    resolve4: async () => ['8.8.8.8'],
    resolve6: async () => [],
    cancel() {},
  };
}

function restoreKey(value: string | undefined) {
  if (value === undefined) delete process.env.PSI_API_KEY;
  else process.env.PSI_API_KEY = value;
}
