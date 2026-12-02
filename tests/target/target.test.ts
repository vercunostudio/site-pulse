import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  parseAuditTarget,
  validateAuditTarget,
  validateFinalAuditTarget,
  type TargetResolver,
} from '../../src/lib/server/target';
import { classifyAddress } from '../../src/lib/server/target/public-address';

const PRIMARY = 'audit.sitepulse-fixture.net';
const REDIRECT = 'www.sitepulse-fixture.net';
const PUBLIC_V4 = '1.1.1.1';
const PUBLIC_V6 = '2606:4700:4700::1111';

type DnsAnswer = string[] | { error: string };
type DnsRecords = Record<string, { a: DnsAnswer; aaaa: DnsAnswer }>;

function dnsFixture(records: DnsRecords) {
  const queries: Array<[string, 4 | 6]> = [];

  async function query(hostname: string, family: 4 | 6) {
    queries.push([hostname, family]);
    const answer = records[hostname]?.[family === 4 ? 'a' : 'aaaa'];
    if (answer === undefined) throw Object.assign(new Error('Unexpected query'), { code: 'ENOTFOUND' });
    if ('error' in answer) throw Object.assign(new Error('Synthetic DNS failure'), { code: answer.error });
    return answer;
  }

  const resolver: TargetResolver = {
    resolve4: (hostname) => query(hostname, 4),
    resolve6: (hostname) => query(hostname, 6),
    cancel() {},
  };

  return { createResolver: () => resolver, queries };
}

test('normalizes a bare hostname with IDNA and preserves canonical path encoding', () => {
  assert.deepEqual(parseAuditTarget('  BÜCHER.sitepulse-fixture.net/a%2fb/./c%3Fd  '), {
    ok: true,
    value: {
      url: 'https://xn--bcher-kva.sitepulse-fixture.net/a%2fb/c%3Fd',
      origin: 'https://xn--bcher-kva.sitepulse-fixture.net',
      hostname: 'xn--bcher-kva.sitepulse-fixture.net',
    },
  });
  assert.deepEqual(parseAuditTarget('HTTP://Audit.SitePulse-Fixture.Net:80/path'), {
    ok: true,
    value: { url: 'http://' + PRIMARY + '/path', origin: 'http://' + PRIMARY, hostname: PRIMARY },
  });
  assert.deepEqual(parseAuditTarget(PRIMARY + ':443'), parseAuditTarget('https://' + PRIMARY));
});

test('rejects unsupported syntax before constructing a resolver', async () => {
  const invalid = [
    null,
    123,
    '',
    'https://' + PRIMARY + '?',
    'https://' + PRIMARY + '#',
    'https://' + PRIMARY + '/path?parameter=yes',
    'https://' + PRIMARY + '/path#fragment',
    'https://' + PRIMARY + ':80',
    'https://' + PRIMARY + ':8443',
    'https://' + PRIMARY + ':',
    'https://user:password@' + PRIMARY + '/',
    'https://@' + PRIMARY + '/',
    'https://%61udit.sitepulse-fixture.net',
    'https:///' + PRIMARY,
    '//' + PRIMARY,
    'https:/' + PRIMARY,
    'ftp://' + PRIMARY,
    'https://' + PRIMARY + '\\path',
    'https://' + PRIMARY + '/a b',
    'https://' + PRIMARY + '/a\tb',
    '\n' + PRIMARY,
    PRIMARY + '.',
    'bad_name.sitepulse-fixture.net',
    '-bad.sitepulse-fixture.net',
    'bad..sitepulse-fixture.net',
    'x'.repeat(64) + '.sitepulse-fixture.net',
  ];
  let resolverCreations = 0;
  for (const input of invalid) {
    const result = await validateAuditTarget(input, () => {
      resolverCreations++;
      throw new Error('This case must stop before DNS');
    });
    assert.deepEqual(result, { ok: false, code: 'INVALID_REQUEST' }, JSON.stringify(input));
  }
  assert.equal(resolverCreations, 0);
});

test('checks the length both before parsing and after canonical serialization', () => {
  const origin = 'https://' + PRIMARY + '/';
  assert.equal(parseAuditTarget(origin + 'x'.repeat(2_048 - origin.length)).ok, true);
  assert.deepEqual(
    parseAuditTarget(origin + 'x'.repeat(2_049 - origin.length)),
    { ok: false, code: 'INVALID_REQUEST' },
  );
  assert.deepEqual(
    parseAuditTarget(origin + 'é'.repeat(400)),
    { ok: false, code: 'INVALID_REQUEST' },
  );
});

test('rejects literal addresses, single labels, and special-use or metadata names', () => {
  for (const input of [
    'https://127.0.0.1',
    'https://1.1.1.1',
    'https://2130706433',
    'https://0x7f000001',
    'https://[2606:4700:4700::1111]',
    'https://[::ffff:127.0.0.1]',
    'https://localhost',
    'https://first.localhost',
    'https://intranet',
    'https://metadata.google.internal',
    'https://metadata.platformequinix.com',
    'https://metadata.packet.net',
    'https://service.home.arpa',
    'https://service.home',
    'https://service.corp',
    'https://service.mail',
    'https://service.local',
    'https://service.alt',
    'https://demo.example.org',
    'https://service.invalid',
    'https://service.test',
    'https://service.onion',
  ]) {
    assert.deepEqual(parseAuditTarget(input), { ok: false, code: 'TARGET_NOT_PUBLIC' }, input);
  }
  assert.equal(parseAuditTarget('https://notexample.org').ok, true);
  assert.equal(parseAuditTarget('https://metadata.packet.net.sitepulse-fixture.net').ok, true);
});

test('classifies IPv4 special ranges and treats regular unicast as public', () => {
  for (const address of [
    '0.0.0.0', '10.2.3.4', '100.127.255.255', '127.0.0.1', '169.254.169.254',
    '172.31.255.255', '192.0.0.9', '192.0.2.1', '192.31.196.1', '192.52.193.1',
    '192.88.99.2', '192.168.0.1', '192.175.48.1', '198.19.255.255',
    '198.51.100.1', '203.0.113.1', '239.255.255.255', '240.0.0.1',
    '255.255.255.255', '168.63.129.16',
  ]) {
    assert.equal(classifyAddress(address, 4), 'non_public', address);
  }
  for (const address of [PUBLIC_V4, '100.128.0.1', '172.32.0.1', '198.20.0.1']) {
    assert.equal(classifyAddress(address, 4), 'public', address);
  }
});

test('classifies IPv6 special, translated, mapped and scoped addresses', () => {
  for (const address of [
    '::', '::1', '::ffff:1.1.1.1', '::ffff:7f00:1', '64:ff9b::7f00:1',
    '64:ff9b:1::1', '100::1', '2001::1', '2001:20::1', '2001:DB8::1',
    '2002::1', '2620:4f:8000::1', '3ffe::1', '3fff:fff::1', '5f00::1', 'fc00::1',
    'fd00:ec2::254', 'fe80::1', 'ff02::1',
  ]) {
    assert.equal(classifyAddress(address, 6), 'non_public', address);
  }
  assert.equal(classifyAddress(PUBLIC_V6, 6), 'public');
  assert.equal(classifyAddress('fe80::1%en0', 6), 'invalid');
  assert.equal(classifyAddress(PUBLIC_V4, 6), 'invalid');
});

test('requires both A and AAAA and accepts one family with no records', async () => {
  const combinations = [
    { a: [PUBLIC_V4], aaaa: [PUBLIC_V6] },
    { a: [PUBLIC_V4], aaaa: { error: 'ENODATA' } },
    { a: [], aaaa: [PUBLIC_V6] },
  ];
  for (const answers of combinations) {
    const { createResolver, queries } = dnsFixture({ [PRIMARY]: answers });
    assert.deepEqual(await validateAuditTarget(PRIMARY, createResolver), parseAuditTarget(PRIMARY));
    assert.deepEqual(queries, [[PRIMARY, 4], [PRIMARY, 6]]);
  }
});

test('rejects private or special addresses in either family even alongside public answers', async () => {
  for (const answers of [
    { a: [PUBLIC_V4, '10.0.0.5'], aaaa: [PUBLIC_V6] },
    { a: [PUBLIC_V4], aaaa: [PUBLIC_V6, 'fd00::1'] },
  ]) {
    const { createResolver } = dnsFixture({ [PRIMARY]: answers });
    assert.deepEqual(
      await validateAuditTarget(PRIMARY, createResolver),
      { ok: false, code: 'TARGET_NOT_PUBLIC' },
    );
  }
});

test('treats failure, wrong-family, malformed, and missing DNS answers as unverifiable', async () => {
  for (const answers of [
    { a: [], aaaa: { error: 'ENODATA' } },
    { a: [PUBLIC_V4], aaaa: { error: 'ENOTFOUND' } },
    { a: { error: 'ESERVFAIL' }, aaaa: [PUBLIC_V6] },
    { a: [PUBLIC_V4], aaaa: { error: 'ETIMEOUT' } },
    { a: [PUBLIC_V4], aaaa: ['not-an-address', PUBLIC_V6] },
    { a: [], aaaa: [PUBLIC_V4] },
    { a: [PUBLIC_V4], aaaa: Array<string>(1) },
  ]) {
    const { createResolver } = dnsFixture({ [PRIMARY]: answers });
    assert.deepEqual(
      await validateAuditTarget(PRIMARY, createResolver),
      { ok: false, code: 'TARGET_UNVERIFIABLE' },
    );
  }
  assert.deepEqual(
    await validateAuditTarget(PRIMARY, () => { throw new Error('Resolver unavailable'); }),
    { ok: false, code: 'TARGET_UNVERIFIABLE' },
  );
});

test('accepts an audited cross-origin destination and emits only the selected origin', async () => {
  const { createResolver, queries } = dnsFixture({
    [PRIMARY]: { a: [PUBLIC_V4], aaaa: [] },
    [REDIRECT]: { a: [], aaaa: [PUBLIC_V6] },
  });

  assert.deepEqual(
    await validateFinalAuditTarget({
      mainDocumentUrl: 'https://' + REDIRECT + '/document?provider=value#fragment',
      finalUrl: 'https://' + PRIMARY + '/redirected',
      finalDisplayedUrl: 'https://' + REDIRECT + '/after-navigation',
    }, createResolver),
    { ok: true, value: { auditedOrigin: 'https://' + REDIRECT } },
  );
  assert.deepEqual(queries, [[REDIRECT, 4], [REDIRECT, 6], [PRIMARY, 4], [PRIMARY, 6]]);
});

test('falls back to the next final URL field only when the preceding field is absent', async () => {
  const { createResolver } = dnsFixture({
    [PRIMARY]: { a: [PUBLIC_V4], aaaa: [] },
    [REDIRECT]: { a: [], aaaa: [PUBLIC_V6] },
  });

  assert.deepEqual(await validateFinalAuditTarget({
    finalUrl: 'http://' + PRIMARY + '/one?#',
    finalDisplayedUrl: 'https://' + REDIRECT + '/two',
  }, createResolver), { ok: true, value: { auditedOrigin: 'http://' + PRIMARY } });
  assert.deepEqual(await validateFinalAuditTarget({
    finalDisplayedUrl: 'https://' + REDIRECT + '/two',
  }, createResolver), { ok: true, value: { auditedOrigin: 'https://' + REDIRECT } });
});

test('rejects malformed or prohibited final fields even when another field is valid', async () => {
  const { createResolver, queries } = dnsFixture({});
  for (const finalDisplayedUrl of [
    null, false, '', PRIMARY, ' https://' + PRIMARY,
    'https://user@' + PRIMARY, 'https://[::1]', 'https://site.local',
  ]) {
    assert.deepEqual(await validateFinalAuditTarget({
      mainDocumentUrl: 'https://' + PRIMARY,
      finalDisplayedUrl,
    }, createResolver), { ok: false, code: 'FINAL_TARGET_REJECTED' });
  }
  assert.deepEqual(
    await validateFinalAuditTarget({}, createResolver),
    { ok: false, code: 'AUDIT_FAILED' },
  );
  assert.deepEqual(queries, []);
});

test('rejects the entire final result when a secondary host is non-public or unverifiable', async () => {
  for (const aaaa of [['fd00::1'], { error: 'ESERVFAIL' }]) {
    const { createResolver } = dnsFixture({
      [PRIMARY]: { a: [PUBLIC_V4], aaaa: [] },
      [REDIRECT]: { a: [PUBLIC_V4], aaaa },
    });
    assert.deepEqual(await validateFinalAuditTarget({
      mainDocumentUrl: 'https://' + PRIMARY,
      finalDisplayedUrl: 'https://' + REDIRECT,
    }, createResolver), { ok: false, code: 'FINAL_TARGET_REJECTED' });
  }
});

test('shares the three-second DNS deadline across both families and all final hosts', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const queries: string[] = [];
  const cancellations: Array<(error: Error) => void> = [];
  let cancelCount = 0;
  const holdQuery = (hostname: string) => {
    queries.push(hostname);
    return new Promise<string[]>((_, reject) => cancellations.push(reject));
  };
  const createResolver = (): TargetResolver => ({
    resolve4: holdQuery,
    resolve6: holdQuery,
    cancel() {
      cancelCount++;
      for (const reject of cancellations) {
        reject(Object.assign(new Error('Cancelled fixture'), { code: 'ECANCELLED' }));
      }
    },
  });

  const pending = validateFinalAuditTarget({
    mainDocumentUrl: 'https://' + PRIMARY,
    finalUrl: 'https://' + REDIRECT,
  }, createResolver);

  assert.deepEqual(queries, [PRIMARY, PRIMARY, REDIRECT, REDIRECT]);
  t.mock.timers.tick(2_999);
  await Promise.resolve();
  assert.equal(cancelCount, 0);

  t.mock.timers.tick(1);
  assert.deepEqual(await pending, { ok: false, code: 'FINAL_TARGET_REJECTED' });
  assert.equal(cancelCount, 1);
});
