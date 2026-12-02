import 'server-only';

import { Resolver } from 'node:dns/promises';
import { addAbortListener } from 'node:events';

import {
  validateAuditTarget,
  validateFinalAuditTarget,
  type TargetResolver,
} from '../target';
import { PsiError } from './errors';
import { normalizePsiAudit, parsePsiPayload, type NormalizedPsiAudit } from './normalize';
import { fetchPsiPayload, type PsiRequest } from './transport';

export { PsiError, type PsiErrorKind } from './errors';
export type { NormalizedPsiAudit } from './normalize';

type ValidatedTarget = Extract<
  Awaited<ReturnType<typeof validateAuditTarget>>, { ok: true }
>['value'];

declare const validatedByPreflight: unique symbol;
type ValidatedPsiTarget = ValidatedTarget & { readonly [validatedByPreflight]: true };
const validatedTargets = new WeakSet<ValidatedTarget>();

type PsiOptions = {
  signal?: AbortSignal;
  request?: PsiRequest;
  createFinalResolver?: () => TargetResolver;
};

/** On a cache miss, run WP02 DNS preflight before reserving admission. */
export async function preflightPsiTarget(input: unknown, createResolver?: () => TargetResolver) {
  const result = await validateAuditTarget(input, createResolver);
  if (!result.ok) return result;

  const target = Object.freeze(result.value);
  validatedTargets.add(target);
  return { ok: true, value: target as ValidatedPsiTarget } as const;
}

/** Pass the same preflight target after a successful WP07 admission reservation. */
export async function runPsiAudit(
  target: ValidatedPsiTarget,
  { signal, request, createFinalResolver = () => new Resolver() }: PsiOptions = {},
): Promise<NormalizedPsiAudit> {
  if (signal?.aborted) throw new PsiError('cancelled');

  if (!validatedTargets.has(target)) throw new PsiError('unvalidated_target');

  const apiKey = process.env.PSI_API_KEY?.trim();
  if (!apiKey) throw new PsiError('missing_credentials');

  const payload = await fetchPsiPayload(target.url, apiKey, signal, request);
  const parsed = parsePsiPayload(payload);
  let abortListener: ReturnType<typeof addAbortListener> | undefined;
  try {
    const finalTarget = await validateFinalAuditTarget(parsed.lighthouse, () => {
      const resolver = createFinalResolver();
      if (signal) abortListener = addAbortListener(signal, () => resolver.cancel());
      return resolver;
    });
    if (signal?.aborted) throw new PsiError('cancelled');
    if (!finalTarget.ok) {
      throw new PsiError(finalTarget.code === 'AUDIT_FAILED'
        ? 'missing_final_target'
        : 'unsafe_final_target');
    }

    return normalizePsiAudit(parsed, {
      submittedOrigin: target.origin,
      auditedOrigin: finalTarget.value.auditedOrigin,
    });
  } finally {
    abortListener?.[Symbol.dispose]();
  }
}
