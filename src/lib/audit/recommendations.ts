/**
 * Deterministic recommendation catalog and selection.
 *
 * Source of truth: docs/PRODUCT_SPEC.md ("Rekomendasi dan cakupan rilis") and
 * docs/SECURITY_REQUIREMENTS.md (passive checks stay tied to their evidence).
 * All recommendation text comes from this SitePulse catalog; nothing is taken
 * from Lighthouse details or provider output.
 */
import type { Recommendation, SecurityCheck, SignalId } from '../contracts';

/** Signals that map to Lighthouse audit scores (the two security checks do not). */
export type AuditSignalId = Exclude<SignalId, 'is-on-https' | 'has-hsts'>;

export const RECOMMENDATION_LIMIT = 5;
/** A candidate needs a valid audit score strictly below 0.90. */
const CANDIDATE_THRESHOLD = 0.9;
/** Scores strictly below 0.50 are high priority; the rest are medium. */
const HIGH_PRIORITY_THRESHOLD = 0.5;

const CATALOG: Record<SignalId, { title: string; impact: string; action: string }> = {
  'largest-contentful-paint': {
    title: 'Largest Contentful Paint is slow',
    impact: 'The main content takes too long to appear on mobile.',
    action: 'Optimize the LCP resource, reduce render-blocking code, and improve server response time.',
  },
  'total-blocking-time': {
    title: 'Total Blocking Time is high',
    impact: 'Long tasks on the main thread delay taps and scrolling.',
    action: 'Break up long JavaScript tasks, split bundles, and trim third-party scripts.',
  },
  'cumulative-layout-shift': {
    title: 'Content shifts while the page loads',
    impact: 'Unexpected layout movement leads to mistapped elements.',
    action: 'Set explicit dimensions for media and reserve space for dynamic embeds.',
  },
  'image-alt': {
    title: 'Images are missing alt text',
    impact: 'Screen-reader users cannot tell what important images show.',
    action: 'Describe content images with alt text and mark decorative images as empty.',
  },
  'color-contrast': {
    title: 'Text contrast is too low',
    impact: 'Low-contrast text is difficult to read, especially in bright light.',
    action: 'Increase foreground and background contrast to meet WCAG AA ratios.',
  },
  'document-title': {
    title: 'The page has no descriptive title',
    impact: 'Browser tabs, bookmarks and search results show fallback text.',
    action: 'Add a unique, descriptive title element to the document.',
  },
  'meta-description': {
    title: 'The meta description is missing',
    impact: 'Search results fall back to page snippets instead of your summary.',
    action: 'Add a concise meta description that describes the page content.',
  },
  'is-on-https': {
    title: 'Insecure requests were detected',
    impact: 'Parts of this page are still delivered over unencrypted HTTP.',
    action: 'Serve the page and all of its resources over HTTPS and redirect HTTP requests.',
  },
  'has-hsts': {
    // Lighthouse assesses strong HSTS; a failing score must not be read as a
    // missing header (see SECURITY_REQUIREMENTS.md).
    title: 'Strong HSTS was not detected',
    impact: 'A short or incomplete HSTS policy offers less protection against future HTTP access.',
    action: 'Deploy Strict-Transport-Security with a long max-age once every response is served over HTTPS.',
  },
};

export type RecommendationInput = {
  signals: Partial<Record<AuditSignalId, number>>;
  security: { https: SecurityCheck; strongHsts: SecurityCheck };
};

type Candidate = { priority: 'high' | 'medium'; score: number };

const PRIORITY_RANK: Record<Candidate['priority'], number> = { high: 0, medium: 1 };

/**
 * Selects at most five recommendations, sorted by priority (high first, HTTPS
 * pinned first within high), then by lowest audit score, then by signal ID
 * lexically.
 *
 * Documented decision: the specification pins HTTPS first within `high` but is
 * silent on where a failed `has-hsts` check sorts. Its Lighthouse audit score
 * for a failed binary check is 0, so it orders by that score (first among
 * medium candidates) under the same "lowest audit score" rule — no separate
 * weight or threshold is introduced.
 */
export function selectRecommendations(input: RecommendationInput): Recommendation[] {
  const candidates = new Map<SignalId, Candidate>();
  for (const [id, score] of Object.entries(input.signals) as Array<[AuditSignalId, number]>) {
    if (typeof score !== 'number' || !(score < CANDIDATE_THRESHOLD)) continue;
    candidates.set(id, {
      priority: score < HIGH_PRIORITY_THRESHOLD ? 'high' : 'medium',
      score,
    });
  }
  if (input.security.https.status === 'needs_attention') {
    candidates.set('is-on-https', { priority: 'high', score: 0 });
  }
  if (input.security.strongHsts.status === 'needs_attention') {
    candidates.set('has-hsts', { priority: 'medium', score: 0 });
  }

  return [...candidates.entries()]
    .sort(([idA, a], [idB, b]) => {
      const byPriority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (byPriority !== 0) return byPriority;
      const aPinned = a.priority === 'high' && idA === 'is-on-https';
      const bPinned = b.priority === 'high' && idB === 'is-on-https';
      if (aPinned !== bPinned) return aPinned ? -1 : 1;
      if (a.score !== b.score) return a.score - b.score;
      return idA < idB ? -1 : idA > idB ? 1 : 0;
    })
    .slice(0, RECOMMENDATION_LIMIT)
    .map(([signalId, candidate]) => ({
      signalId,
      priority: candidate.priority,
      ...CATALOG[signalId],
    }));
}
