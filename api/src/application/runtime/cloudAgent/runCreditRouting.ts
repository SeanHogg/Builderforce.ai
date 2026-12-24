/**
 * The credit-policy routing flags a cloud run's proxy is built with — the run's half of
 * the ONE credit policy (`creditPolicy` → `creditRoutingFlags`), so a Free run (or a paid
 * run at zero credits) never falls through onto the operator-funded paid coders
 * (`CODING_PREMIUM_FALLBACK_MODELS` / `CODING_BACKSTOP_MODELS`).
 *
 * `routing.paidModelsAllowed` is decided at admission by `resolveCloudRouting` and re-read
 * on every resumed tick by {@link refreshRunCreditRouting}: a paid run that drains its
 * credits mid-run closes its overflow from the next tick. A routing without the field is
 * read as closed — never spend operator money on a guess.
 */
import { buildDatabase } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { creditRoutingFlags, type CreditRoutingFlags } from '../../credits/creditPolicy';
import { tenantCreditPolicy } from '../../credits/tenantCreditPolicy';
import type { CloudRouting } from './routing';

export function cloudRunCreditRouting(routing: Pick<CloudRouting, 'effectivePlan' | 'paidModelsAllowed'>): CreditRoutingFlags {
  return creditRoutingFlags({ paidModelsAllowed: routing.paidModelsAllowed === true });
}

/**
 * A resumed tick's routing with its credit route re-read (route-only: a plan credits cannot
 * unlock reads no wallet). The plan facts stay as admitted. This tick's `premiumEntitled` is
 * DERIVED from the admission-time entitlement (`admittedPremiumEntitled`, carried unchanged)
 * and this tick's credits — never from the previous tick's narrowed value — so a wallet blip
 * or a drain-then-top-up costs premium for one tick at most.
 *
 * State persisted without `limitsExempt` re-derives it once through `deriveLimitsExempt` (the
 * run's submitter) instead of reading an exempt run as metered; the result is carried on.
 */
export async function refreshRunCreditRouting(
  env: Env,
  tenantId: number,
  routing: CloudRouting,
  deriveLimitsExempt?: () => Promise<boolean>,
): Promise<CloudRouting> {
  const limitsExempt = routing.limitsExempt ?? (deriveLimitsExempt ? await deriveLimitsExempt() : false);
  const admittedPremiumEntitled = routing.admittedPremiumEntitled ?? routing.premiumEntitled;
  const policy = await tenantCreditPolicy(() => buildDatabase(env), env, {
    tenantId,
    effectivePlan: routing.effectivePlan,
    limitsExempt,
    tenantUsageOverride: routing.tenantUsageOverride ?? null,
  }, { routeOnly: true });
  return {
    ...routing,
    limitsExempt,
    admittedPremiumEntitled,
    paidModelsAllowed: policy.paidModelsAllowed,
    premiumEntitled: admittedPremiumEntitled && policy.paidModelsAllowed,
  };
}
