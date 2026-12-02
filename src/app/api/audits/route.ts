import { createPostAuditsHandler } from '../../../lib/server/audits/post';

export const runtime = 'nodejs';
export const maxDuration = 120;

export const POST = createPostAuditsHandler();
