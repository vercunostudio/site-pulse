// Canonical test bootstrap, loaded once per test process via:
//   tsx --test --import ./tests/bootstrap.mjs tests/
//
// 1. Maps `server-only` to Next's compiled empty module, matching Next's own
//    server compiler so server-only modules can run under the Node test runner.
// 2. Installs an offline network guard BEFORE any test or production module
//    runs. Every outbound socket, HTTP(S) request, DNS resolution and fetch
//    throws instead of silently leaving the machine. Legitimate network use in
//    tests must go through injected fakes (e.g. the `PsiRequest` seam of the
//    PSI transport or substituted `TargetResolver`s).
import { registerHooks } from 'node:module';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import dnsPromises from 'node:dns/promises';

const serverOnlyMarker = import.meta.resolve('next/dist/compiled/server-only/empty.js');

registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === 'server-only'
      ? { url: serverOnlyMarker, shortCircuit: true }
      : nextResolve(specifier, context);
  },
});

export const GUARD_ERROR = /offline tests forbid network access/i;

function forbid(ownerName, owner, method) {
  if (typeof owner[method] !== 'function') return;
  owner[method] = function forbidden() {
    throw new Error(
      `Offline tests forbid network access: ${ownerName}.${method}() was called.`
        + ' Inject a fake transport (e.g. the PsiRequest seam) or a substituted resolver instead.',
    );
  };
}

for (const method of ['request', 'get']) {
  forbid('node:http', http, method);
  forbid('node:https', https, method);
}
for (const method of ['connect', 'createConnection']) {
  forbid('node:net', net, method);
}
forbid('node:tls', tls, 'connect');

const DNS_METHODS = [
  'lookup', 'lookupService', 'resolve4', 'resolve6', 'resolveAny', 'resolveCaa',
  'resolveCname', 'resolveMx', 'resolveNaptr', 'resolveNs', 'resolvePtr',
  'resolveSoa', 'resolveSrv', 'resolveTxt', 'reverse',
];
for (const method of DNS_METHODS) {
  forbid('node:dns', dns, method);
  forbid('node:dns/promises', dnsPromises, method);
}
for (const prototype of [dns.Resolver.prototype, dnsPromises.Resolver.prototype]) {
  for (const method of DNS_METHODS.slice(2)) forbid('node:dns Resolver', prototype, method);
}

if (typeof globalThis.fetch === 'function') {
  forbid('globalThis', globalThis, 'fetch');
}
