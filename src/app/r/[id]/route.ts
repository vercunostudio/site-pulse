import { createGetReportHandler } from '../../../lib/server/audits/report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = createGetReportHandler();
