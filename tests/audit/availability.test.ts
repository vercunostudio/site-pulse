import assert from 'node:assert/strict';
import { test } from 'node:test';

import { liveAuditsEnabled } from '../../src/components/site/availability';

test('availability reads current configuration and fails closed with incomplete credentials', () => {
  const env = {
    APP_ORIGIN: 'http://localhost:3000',
    AUDITS_ENABLED: 'false',
    PSI_API_KEY: 'offline-fixture',
    UPSTASH_REDIS_REST_URL: 'https://store.fixture.invalid',
    UPSTASH_REDIS_REST_TOKEN: 'offline-fixture',
    AUDIT_HMAC_SECRET: 'offline-fixture',
  };
  assert.equal(liveAuditsEnabled(env), false);
  env.AUDITS_ENABLED = 'true';
  assert.equal(liveAuditsEnabled(env), true);
  env.PSI_API_KEY = '';
  assert.equal(liveAuditsEnabled(env), false);
  assert.equal(liveAuditsEnabled({ ...env, AUDITS_ENABLED: 'invalid' }), false);
});
