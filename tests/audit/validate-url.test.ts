import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkUrl } from '../../src/components/audit/validate-url';

/**
 * Regression coverage for the hero pre-check (WP06D.1) pulled into WP06D.2
 * review. The validator stays cosmetic — the server remains the trust
 * boundary — so these assertions pin the documented public rules and the
 * messages the form surfaces verbatim.
 */

test('checkUrl rejects empty and whitespace-only input', () => {
  const empty = checkUrl('');
  assert.equal(empty.ok, false);
  assert.equal(empty.ok ? null : empty.reason, 'Enter a website URL, like example.com.');
  assert.equal(checkUrl('   ').ok, false);
});

test('checkUrl rejects overlong URLs', () => {
  const long = `https://example.com/${'a'.repeat(2100)}`;
  const check = checkUrl(long);
  assert.equal(check.ok, false);
  assert.equal(check.ok ? null : check.reason, 'Keep the URL under 2048 characters.');
});

test('checkUrl rejects forbidden characters', () => {
  for (const value of ['https://exa mple.com', 'https://example.com\\path', 'https://exa\tmple.com']) {
    const check = checkUrl(value);
    assert.equal(check.ok, false, value);
    assert.equal(
      check.ok ? null : check.reason,
      'Remove spaces or special control characters from the URL.',
    );
  }
});

test('checkUrl rejects non-web schemes', () => {
  for (const value of ['ftp://example.com', 'javascript:alert(1)', 'file:///etc/hosts']) {
    const check = checkUrl(value);
    assert.equal(check.ok, false, value);
    assert.equal(check.ok ? null : check.reason, 'Use an http or https web address.');
  }
});

test('checkUrl accepts bare hostnames and defaults them to https', () => {
  const check = checkUrl('example.com');
  assert.deepEqual(check, { ok: true, value: 'https://example.com' });
  assert.deepEqual(checkUrl('  example.com/path  '), {
    ok: true,
    value: 'https://example.com/path',
  });
});

test('checkUrl preserves explicit http and https schemes', () => {
  assert.deepEqual(checkUrl('http://example.com'), { ok: true, value: 'http://example.com' });
  assert.deepEqual(checkUrl('https://example.com/page'), {
    ok: true,
    value: 'https://example.com/page',
  });
});

test('checkUrl rejects credentials and raw addresses', () => {
  for (const [value, reason] of [
    ['https://user@example.com', 'Credentials in the URL are not allowed.'],
    ['https://192.168.1.4', 'Enter a domain name — raw IP addresses are not audited.'],
    ['https://10.0.0.1/path', 'Enter a domain name — raw IP addresses are not audited.'],
  ] as const) {
    const check = checkUrl(value);
    assert.equal(check.ok, false, value);
    assert.equal(check.ok ? null : check.reason, reason);
  }
});

test('checkUrl rejects non-public hosts', () => {
  // A bare loopback name fails the suffix rule first; dotted private names
  // reach the public-host rule. Either way the address is rejected.
  const bare = checkUrl('https://localhost');
  assert.equal(bare.ok, false);
  assert.equal(
    bare.ok ? null : bare.reason,
    'Enter a full domain with a suffix, like example.com.',
  );
  for (const value of [
    'https://shop.localhost',
    'https://printer.local',
    'https://service.internal',
    'https://metadata.google.internal',
  ]) {
    const check = checkUrl(value);
    assert.equal(check.ok, false, value);
    assert.equal(check.ok ? null : check.reason, 'Only public websites can be audited.');
  }
});

test('checkUrl only allows the standard port for the scheme', () => {
  assert.equal(checkUrl('https://example.com:8080').ok, false);
  assert.equal(checkUrl('http://example.com:8080').ok, false);
  assert.equal(checkUrl('https://example.com:80').ok, false);
  assert.equal(checkUrl('http://example.com:443').ok, false);
  assert.equal(checkUrl('https://example.com:443').ok, true);
  assert.equal(checkUrl('http://example.com:80').ok, true);
});

test('checkUrl requires a domain suffix', () => {
  for (const value of ['https://intranet', 'https://example./path']) {
    const check = checkUrl(value);
    assert.equal(check.ok, false, value);
    assert.equal(
      check.ok ? null : check.reason,
      'Enter a full domain with a suffix, like example.com.',
    );
  }
});

test('checkUrl rejects malformed domain labels', () => {
  for (const value of ['https://example..com', `https://${'a'.repeat(64)}.com`]) {
    const check = checkUrl(value);
    assert.equal(check.ok, false, value);
    assert.equal(check.ok ? null : check.reason, 'That domain is not a valid public address.');
  }
});

test('checkUrl tolerates a trailing dot and uppercase schemes', () => {
  assert.equal(checkUrl('https://EXAMPLE.COM/path').ok, true);
  assert.equal(checkUrl('example.com.').ok, true);
});


test('checkUrl keeps queries and fragments out of the audit request, including empty delimiters', () => {
  for (const value of ['example.com/path?q=1', 'example.com/path?', 'example.com/#fragment', 'example.com/#']) {
    assert.deepEqual(checkUrl(value), { ok: false, reason: 'Remove the query string or fragment from the URL.' });
  }
  assert.equal(checkUrl('example.com/path%3Fpart%23key').ok, true);
});
