/**
 * THE MEDIA CREDIT POLICY — which model tier an image or a clip may be served from, for the
 * tenant making the request.
 *
 * Media follows the same rule as chat (`creditPolicy`): paid models are what credits buy.
 * A paid plan with credits gets the paid pool; a paid plan at zero credits, and every Free
 * plan, gets the free tier only (the generation still works, it is just never a paid
 * model). Pinning a paid-only video model without credits is refused 402
 * `ai_credits_exhausted` (`gateAiCredits`), because serving a different model would be
 * silent. A superadmin, or an account with an unlimited-usage override, is unmetered.
 *
 * The debit itself is not here: a media row carries its real vendor cost and the usage
 * writer's debit hook turns that into credits (nothing for a FREE tier model).
 *
 * The reads are the ONE tenant credit loader's (`tenantCreditPolicy`).
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { CreditPolicy } from './creditPolicy';
import { tenantCreditPolicy, type TenantCreditAccess } from './tenantCreditPolicy';

/** The facts of a caller's access this policy reads. */
export type MediaCreditAccess = TenantCreditAccess;

/** The policy for this caller. A failed balance read serves the free tier: never spend platform money on a guess. */
export function mediaCreditPolicy(db: Db, env: Env, access: MediaCreditAccess): Promise<CreditPolicy> {
  return tenantCreditPolicy(db, env, access);
}
