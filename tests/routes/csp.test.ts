import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NextRequest } from 'next/server';

import { config, proxy } from '../../src/proxy';
import nextConfig from '../../next.config';

test('framework headers cover fallback HTML and report redirects before route handling', async () => {
  const rules = await nextConfig.headers();
  const baseline = rules.find(({ source }) => source.includes('?!'))?.headers;
  assert.match(baseline?.find(({ key }) => key === 'Content-Security-Policy')?.value ?? '', /frame-ancestors 'none'/);
  assert.ok(rules.find(({ source }) => source === '/:path*')?.headers
    .some(({ key, value }) => key === 'X-Content-Type-Options' && value === 'nosniff'));
  assert.equal(nextConfig.skipTrailingSlashRedirect, true);
});

test('the report trailing-slash redirect keeps the bearer path and privacy headers', () => {
  const path = '/r/AAAAAAAAAAAAAAAAAAAAAA';
  const response = proxy(new NextRequest('https://sitepulse.fixture.dev' + path + '/'));
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('location'), 'https://sitepulse.fixture.dev' + path);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(proxy(new NextRequest('https://sitepulse.fixture.dev' + path)).headers.get('x-middleware-next'), '1');
});

test('home and demo use a fresh SSR nonce with tight resource and framing policies', () => {
  assert.deepEqual(config.matcher, ['/', '/demo', '/r/:path*']);
  const nonces = new Set<string>();
  for (const path of ['/', '/demo']) {
    for (let i = 0; i < 2; i++) {
      const request = new NextRequest('https://sitepulse.fixture.dev' + path, {
        headers: { 'content-security-policy': "script-src 'self'" },
      });
      const response = proxy(request);
      const csp = response.headers.get('content-security-policy') ?? '';
      assert.equal(response.headers.get('x-middleware-request-content-security-policy'), csp);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      const nonce = /script-src 'nonce-([A-Za-z0-9+/]{24})' 'strict-dynamic'/.exec(csp)?.[1];
      assert.ok(nonce);
      assert.ok(csp.includes(`style-src 'self' 'nonce-${nonce}'`));
      assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
      for (const directive of ["default-src 'none'", "font-src 'self'", "img-src 'self'",
        "connect-src 'self'", "style-src-attr 'none'", "base-uri 'self'",
        "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'"]) {
        assert.ok(csp.split('; ').includes(directive), directive);
      }
      nonces.add(nonce);
    }
  }
  assert.equal(nonces.size, 4);
});
