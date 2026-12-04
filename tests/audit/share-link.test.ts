import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildShareUrl,
  formatInstant,
  shareExpiryCopy,
  shareUnavailableCopy,
} from '../../src/components/audit/share-link';

test('builds the absolute share URL from the returned path and page origin', () => {
  assert.equal(
    buildShareUrl('/r/AbC123_-xyzAbC123_-xyw', 'https://sitepulse.example.com'),
    'https://sitepulse.example.com/r/AbC123_-xyzAbC123_-xyw',
  );
  // A path with a trailing slash or query would not come from the contract.
  assert.equal(buildShareUrl('/r/abc/', 'https://sitepulse.example.com'), null);
  assert.equal(buildShareUrl('/r/abc?x=1', 'https://sitepulse.example.com'), null);
  assert.equal(buildShareUrl('/r/', 'https://sitepulse.example.com'), null);
  assert.equal(buildShareUrl('/r/AbC123_-xyz', 'https://sitepulse.example.com'), null);
  assert.equal(buildShareUrl('/r/AbC123_-xyzAbC123_-xyx', 'https://sitepulse.example.com'), null);
  assert.equal(buildShareUrl('/r/AbC123_-xyzAbC123_-xyw', 'https://user@sitepulse.example.com'), null);
  assert.equal(buildShareUrl('/demo', 'https://sitepulse.example.com'), null);
  assert.equal(buildShareUrl('https://evil.example/r/abc', 'https://sitepulse.example.com'), null);
  assert.equal(buildShareUrl('/r/AbC123_-xyzAbC123_-xyw', 'not a url'), null);
});

test('formatInstant slices UTC instants without timezone reinterpretation', () => {
  assert.equal(formatInstant('2026-12-10T08:00:00.000Z'), '2026-12-10 08:00 UTC');
  assert.equal(formatInstant('2026-01-01T23:59:59.999Z'), '2026-01-01 23:59 UTC');
  // Anything that is not the canonical ISO shape passes through unchanged.
  assert.equal(formatInstant('not-a-date'), 'not-a-date');
  assert.equal(formatInstant('2026-12-10'), '2026-12-10');
});

test('the expiry copy states the seven-day scope with the formatted instant', () => {
  const copy = shareExpiryCopy('2026-12-10T08:00:00.000Z');
  assert.match(copy, /seven days/);
  assert.match(copy, /2026-12-10 08:00 UTC/);
});

test('share unavailability copy covers both documented reasons', () => {
  const limited = shareUnavailableCopy('rate_limited');
  const store = shareUnavailableCopy('store_unavailable');
  assert.match(limited, /share limit/);
  assert.match(store, /temporarily unavailable/);
  assert.match(store, /could not be confirmed/);
  for (const copy of [limited, store]) {
    assert.match(copy, /report itself is unaffected/);
  }
});
