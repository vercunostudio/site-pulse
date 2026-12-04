import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cacheHmac, createStoreCrypto, hashRequesterIdentity, hostCapHmac, isValidShareId } from '../../src/lib/server/store';

const crypto = createStoreCrypto('offline-store-test-hmac-secret');

test('share IDs are 22-char base64url encoding exactly 16 random bytes', () => {
  const seen = new Set<string>();
  for (let index = 0; index < 50; index += 1) {
    const id = crypto.randomShareId();
    assert.equal(id.length, 22);
    assert.match(id, /^[A-Za-z0-9_-]{22}$/);
    assert.ok(isValidShareId(id));
    assert.equal(Buffer.from(id, 'base64url').length, 16);
    seen.add(id);
  }
  assert.equal(seen.size, 50);
});

test('share ID validation rejects malformed or non-canonical values before lookup', () => {
  for (const invalid of [
    '', 'short', 'a'.repeat(21), 'a'.repeat(23), 'a'.repeat(22) + '=',
    'a+b/cdEFghijklmnopqrst', 'AAAAAAAAAAAAAAAAAAAAAA/',
    '----------------------------------------',
  ]) {
    assert.equal(isValidShareId(invalid), false, invalid);
  }
});

test('requester identity hashes are deterministic and never contain the raw IP', () => {
  const v4 = hashRequesterIdentity(crypto, '203.0.113.7');
  assert.equal(v4, hashRequesterIdentity(crypto, '203.0.113.7'));
  assert.notEqual(v4, hashRequesterIdentity(crypto, '203.0.113.8'));
  assert.ok(!v4.includes('203.0.113.7'));
  assert.match(v4, /^[A-Za-z0-9_-]{43}$/);
});

test('IPv6 identities collapse to the /64 prefix', () => {
  const same64a = hashRequesterIdentity(crypto, '2001:db8:1234:5678::1');
  const same64b = hashRequesterIdentity(crypto, '2001:db8:1234:5678:9abc:def0:1234:5678');
  const other64 = hashRequesterIdentity(crypto, '2001:db8:1234:5679::1');
  assert.equal(same64a, same64b);
  assert.notEqual(same64a, other64);
  // Full and abbreviated forms of the same address share one bucket.
  assert.equal(
    hashRequesterIdentity(crypto, '2001:db8:1234:5678:0000:0000:0000:0001'),
    hashRequesterIdentity(crypto, '2001:db8:1234:5678::1'),
  );
  // IPv4-mapped addresses share the corresponding IPv4 identity.
  assert.equal(
    hashRequesterIdentity(crypto, '::ffff:203.0.113.7'),
    hashRequesterIdentity(crypto, '203.0.113.7'),
  );
  assert.notEqual(
    hashRequesterIdentity(crypto, '::ffff:203.0.113.7'),
    hashRequesterIdentity(crypto, '::ffff:203.0.113.8'),
  );
});

test('IPv6 identity handles long compression and equivalent mapped spellings', () => {
  assert.equal(hashRequesterIdentity(crypto, '2600::'),
    hashRequesterIdentity(crypto, '2600:0:0:0:0:0:0:0'));
  assert.notEqual(hashRequesterIdentity(crypto, '2600::'), hashRequesterIdentity(crypto, undefined));
  assert.equal(hashRequesterIdentity(crypto, '0:0:0:0:0:ffff:cb00:7107'),
    hashRequesterIdentity(crypto, '203.0.113.7'));
});

test('missing or unparseable identities share one limited fallback bucket', () => {
  const shared = hashRequesterIdentity(crypto, undefined);
  assert.equal(shared, hashRequesterIdentity(crypto, 'not-an-ip'));
  assert.equal(shared, hashRequesterIdentity(crypto, ':::'));
  assert.equal(shared, hashRequesterIdentity(crypto, '999.999.999.999'));
  assert.notEqual(shared, hashRequesterIdentity(crypto, '203.0.113.7'));
});

test('cache HMAC is stable per canonical URL and never exposes it', () => {
  const url = 'https://fixture-site.dev/guide?synthetic=hidden';
  const hmac = cacheHmac(crypto, url);
  assert.equal(hmac, cacheHmac(crypto, url));
  assert.notEqual(hmac, cacheHmac(crypto, 'https://fixture-site.dev/other'));
  assert.ok(!hmac.includes('fixture-site'));
  assert.match(hmac, /^[A-Za-z0-9_-]{43}$/);
});

test('hostname cap HMAC is case-insensitive and never exposes the hostname', () => {
  assert.equal(hostCapHmac(crypto, 'Fixture-Site.dev'), hostCapHmac(crypto, 'fixture-site.dev'));
  assert.notEqual(hostCapHmac(crypto, 'fixture-site.dev'), hostCapHmac(crypto, 'other-fixture.dev'));
  assert.ok(!hostCapHmac(crypto, 'fixture-site.dev').includes('fixture'));
});

test('lease tokens are random 128-bit values', () => {
  const tokens = new Set(Array.from({ length: 20 }, () => crypto.randomToken()));
  assert.equal(tokens.size, 20);
  for (const token of tokens) assert.equal(Buffer.from(token, 'base64url').length, 16);
});
