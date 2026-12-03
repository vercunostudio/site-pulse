import assert from 'node:assert/strict';
import { test } from 'node:test';

import { demoAudit } from '../../src/data/demo-audit';

/**
 * /demo serves this exact fixture (docs/API_CONTRACTS.md): complete sample
 * data with source 'demo', built by the deterministic pipeline, offline.
 */
test('the demo fixture is a complete, labeled sample audit', () => {
  assert.equal(demoAudit.source, 'demo');
  assert.equal(demoAudit.status, 'complete');
  assert.equal(demoAudit.schemaVersion, 1);
  assert.equal(demoAudit.scoringVersion, 'sitepulse-v1');
  assert.equal(demoAudit.strategy, 'mobile');
  assert.equal(demoAudit.health.status, 'complete');
  for (const category of Object.values(demoAudit.categories)) {
    assert.equal(category.status, 'available', 'the demo fixture shows a complete category strip');
  }
  assert.ok(demoAudit.recommendations.length > 0, 'the demo fixture demonstrates the recommendation list');
  assert.ok(demoAudit.recommendations.length <= 5);
});

test('the demo fixture carries sample origin and timestamps in contract shape', () => {
  assert.match(demoAudit.target.submittedOrigin, /^https:\/\//);
  assert.equal(demoAudit.target.auditedOrigin, demoAudit.target.submittedOrigin);
  assert.equal(demoAudit.observedAt, '2026-01-15T08:00:00.000Z');
});
