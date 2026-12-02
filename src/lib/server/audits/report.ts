import 'server-only';

import type { AuditSnapshot, HealthScore, Metric, SecurityCheck } from '../../contracts';
import { readAuditStoreConfig, readConsultationUrl, type AuditEnvironment } from '../config';
import { createAuditStore, isValidShareId } from '../store';
import { publicSnapshot } from './public-snapshot';

const REPORT_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self'",
};
const ENTITIES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};
const UNAVAILABLE = {
  not_reported: 'Unavailable (not reported)',
  invalid_data: 'Unavailable (invalid data)',
  not_applicable: 'Unavailable (not applicable)',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

function htmlPage(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | SitePulse</title></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
  return new Response(html, { status, headers: REPORT_HEADERS });
}

function metricText(metric: Metric, unit = ''): string {
  return metric.status === 'available' ? String(metric.value) + unit : UNAVAILABLE[metric.reason];
}

function securityText(check: SecurityCheck): string {
  if (check.status === 'unavailable') return UNAVAILABLE[check.reason];
  return check.status === 'pass' ? 'Pass' : 'Needs attention';
}

function healthText(health: HealthScore): string {
  if (health.status === 'unavailable') return `Health score unavailable · ${health.coveragePercent}% coverage`;
  return health.status === 'partial'
    ? `Health score ${health.score}/100 · Partial score · ${health.coveragePercent}% coverage`
    : `Health score ${health.score}/100 · ${health.coveragePercent}% coverage`;
}

function renderReport(audit: AuditSnapshot, consultationUrl?: string): Response {
  const { target, categories, lab, security, health, recommendations, observedAt } = audit;
  const actions = recommendations.map(({ priority, title, impact, action }) =>
    `<li><h3>${escapeHtml(title)}</h3><p>Priority ${priority}</p><p>${escapeHtml(impact)} ${escapeHtml(action)}</p></li>`,
  ).join('');
  const auditStatus = audit.status === 'partial' ? 'Partial audit' : 'Complete audit';
  const auditedOrigin = target.auditedOrigin !== target.submittedOrigin
    ? `<dt>Audited origin</dt><dd>${escapeHtml(target.auditedOrigin)}</dd>` : '';
  const consultation = consultationUrl
    ? `<p><a href="${escapeHtml(consultationUrl)}">Book a VERCUNO consultation</a></p>` : '';

  return htmlPage('Shared SitePulse audit', `
    <p>${auditStatus} · Mobile Lighthouse ${escapeHtml(audit.lighthouseVersion)}</p>
    <p>${healthText(health)}</p>
    <dl>
      <dt>Submitted origin</dt><dd>${escapeHtml(target.submittedOrigin)}</dd>
      ${auditedOrigin}
      <dt>Measured at</dt><dd><time datetime="${escapeHtml(observedAt)}">${escapeHtml(observedAt)}</time></dd>
    </dl>
    <p>Page paths are omitted from shared reports.</p>
    <h2>Lighthouse scores</h2>
    <dl>
      <dt>Performance</dt><dd>${metricText(categories.performance, '/100')}</dd>
      <dt>Accessibility</dt><dd>${metricText(categories.accessibility, '/100')}</dd>
      <dt>SEO</dt><dd>${metricText(categories.seo, '/100')}</dd>
      <dt>Best Practices</dt><dd>${metricText(categories.bestPractices, '/100')}</dd>
    </dl>
    <h2>Lab metrics</h2>
    <dl>
      <dt>Largest Contentful Paint</dt><dd>${metricText(lab.lcpMs, ' ms')}</dd>
      <dt>Cumulative Layout Shift</dt><dd>${metricText(lab.cls)}</dd>
      <dt>Total Blocking Time</dt><dd>${metricText(lab.tbtMs, ' ms')}</dd>
    </dl>
    <h2>Basic security checks</h2>
    <p>These passive Lighthouse checks cover HTTPS, mixed content, and strong HSTS for this page.</p>
    <dl>
      <dt>HTTPS and mixed content</dt><dd>${securityText(security.https)}</dd>
      <dt>Strong HSTS</dt><dd>${securityText(security.strongHsts)}</dd>
    </dl>
    <h2>Recommendations</h2>
    ${actions ? `<ol>${actions}</ol>` : '<p>SitePulse found no matching recommendations in the available audit data.</p>'}
    ${consultation}
  `);
}

const notFound = () => htmlPage('Report not found', '<p>This report is unavailable.</p>', 404);

export function createGetReportHandler({
  env = process.env,
  openStore = createAuditStore,
}: { env?: AuditEnvironment; openStore?: typeof createAuditStore } = {}) {
  return async function getReport(
    _request: Request,
    { params }: { params: Promise<{ id: string }> },
  ): Promise<Response> {
    const { id } = await params;
    if (!isValidShareId(id)) return notFound();
    try {
      const store = openStore(readAuditStoreConfig(env));
      const audit = publicSnapshot(await store.getShare(id));
      return audit ? renderReport(audit, readConsultationUrl(env)) : notFound();
    } catch {
      return htmlPage('Report temporarily unavailable', '<p>Try opening this report again later.</p>', 503);
    }
  };
}
