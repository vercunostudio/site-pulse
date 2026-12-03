import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NextRequest } from 'next/server';

import { config, proxy } from '../../src/proxy';

test('home and demo use a fresh SSR nonce with tight resource and framing policies', () => {
  assert.deepEqual(config.matcher, ['/', '/demo']);
  const nonces = new Set<string>();
  for (const path of config.matcher) {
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
