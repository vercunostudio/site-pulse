/* eslint-disable @next/next/no-head-element, @next/next/no-css-tags, @next/next/no-html-link-for-pages -- This standalone HTML document has no Next.js page runtime. */
import type { AuditSnapshot } from '../../lib/contracts';
import { ConsultationAction } from './consultation-action';
import { ReportMethodology } from './report-methodology';
import { ReportSheet } from './report-sheet';

export type SharedReportView =
  | { status: 200; snapshot: AuditSnapshot; consultationUrl?: string }
  | { status: 404 | 503 };

export function SharedReportDocument({ view }: { view: SharedReportView }) {
  const title = view.status === 200 ? 'Shared SitePulse audit'
    : view.status === 404 ? 'Report not found' : 'Report temporarily unavailable';

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${title} | SitePulse`}</title>
        <link rel="stylesheet" href="/sitepulse-report/components.css" />
        <link rel="stylesheet" href="/sitepulse-report/document.css" />
      </head>
      <body>
        <header className="shared-report-header">
          <a href="/">SitePulse / VERCUNO</a>
          {view.status === 200 && <a href="#method">Methodology</a>}
        </header>
        <main>
          <div className="shared-report-content">
            <h1>{title}</h1>
            {view.status === 200 ? (
              <SharedMeasurement view={view} />
            ) : (
              <p>{view.status === 404 ? 'This report is unavailable.' : 'Try opening this report again later.'}</p>
            )}
          </div>
          {view.status === 200 && <ReportMethodology />}
        </main>
      </body>
    </html>
  );
}

function SharedMeasurement({ view }: { view: Extract<SharedReportView, { status: 200 }> }) {
  const { snapshot, consultationUrl } = view;
  const { target } = snapshot;

  return (
    <>
      <p className="shared-report-status">{snapshot.status === 'partial' ? 'Partial audit' : 'Complete audit'}</p>
      <dl className="shared-report-origins">
        <div><dt>Submitted origin</dt><dd>{target.submittedOrigin}</dd></div>
        {target.submittedOrigin !== target.auditedOrigin && (
          <div><dt>Audited origin</dt><dd>{target.auditedOrigin}</dd></div>
        )}
      </dl>
      <p className="shared-report-note">Page paths are omitted from shared reports.</p>
      <h2 className="sr-only">Audit measurements</h2>
      <ReportSheet snapshot={snapshot} />
      <section className="shared-report-cta" aria-labelledby="consultation-title">
        <h2 id="consultation-title">Consultation</h2>
        <ConsultationAction
          url={consultationUrl}
          className="shared-report-action"
          disabledClassName="shared-report-action-disabled"
        />
        {!consultationUrl && <p>Consultation booking is currently unavailable.</p>}
      </section>
    </>
  );
}
