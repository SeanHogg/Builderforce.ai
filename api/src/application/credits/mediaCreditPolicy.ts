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
 */
import type { PlanTier } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { UNLIMITED } from '../../domain/tenant/limitResolver';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { aiCreditsWallet } from './creditLedger';
import { creditPolicy, type CreditPolicy } from './creditPolicy';

/** The facts of a caller's access this policy reads. */
export interface MediaCreditAccess {
  tenantId: number;
  effectivePlan: PlanTier;
  /** The caller's plan usage-limit exemption (`TenantAccess.limitsExempt`). */
  limitsExempt: boolean;
  tenantUsageOverride: number | null;
}

/** The policy for this caller. A failed balance read serves the free tier: never spend platform money on a guess. */
export async function mediaCreditPolicy(db: Db, env: Env, access: MediaCreditAccess): Promise<CreditPolicy> {
  const unmetered = access.limitsExempt || access.tenantUsageOverride === UNLIMITED;
  let balance = 0;
  if (!unmetered) {
    try {
      balance = await aiCreditsWallet.balance(db, env, access.tenantId);
    } catch (error) {
      reportCaughtError(error, { source: 'application/credits/mediaCreditPolicy.ts', operation: 'mediaCreditPolicy', context: { tenantId: access.tenantId } });
    }
  }
  return creditPolicy({ plan: access.effectivePlan, balance, unmetered });
}
