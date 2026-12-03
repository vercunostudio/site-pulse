import 'server-only';

import { text } from 'node:stream/consumers';
import { createElement } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import { SharedReportDocument, type SharedReportView } from '../../../components/report/shared-report-document';
import { readAuditStoreConfig, readConsultationUrl, type AuditEnvironment } from '../config';
import { createAuditStore, isValidShareId } from '../store';
import { publicSnapshot } from './public-snapshot';

const REPORT_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': [
    "default-src 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "connect-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
  ].join('; '),
};

async function renderReport(view: SharedReportView): Promise<Response> {
  // The document is entirely static. React emits no client bootstrap, and the
  // route sends its HTML only after the lookup and prerender have both completed.
  const { prelude } = await prerenderToNodeStream(createElement(SharedReportDocument, { view }));
  return new Response(await text(prelude), { status: view.status, headers: REPORT_HEADERS });
}

export function createGetReportHandler({
  env = process.env,
  openStore = createAuditStore,
}: { env?: AuditEnvironment; openStore?: typeof createAuditStore } = {}) {
  return async function getReport(
    _request: Request,
    { params }: { params: Promise<{ id: string }> },
  ): Promise<Response> {
    const { id } = await params;
    if (!isValidShareId(id)) return renderReport({ status: 404 });

    let audit: ReturnType<typeof publicSnapshot>;
    try {
      const store = openStore(readAuditStoreConfig(env));
      audit = publicSnapshot(await store.getShare(id));
    } catch {
      return renderReport({ status: 503 });
    }

    return audit
      ? renderReport({ status: 200, snapshot: audit, consultationUrl: readConsultationUrl(env) })
      : renderReport({ status: 404 });
  };
}
