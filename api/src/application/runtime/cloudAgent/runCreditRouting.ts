/**
 * The credit-policy routing flags a cloud run's proxy is built with — the run's half of
 * the ONE credit policy (`creditPolicy` → `creditRoutingFlags`), so a Free run (or a paid
 * run at zero credits) never falls through onto the operator-funded paid coders
 * (`CODING_PREMIUM_FALLBACK_MODELS` / `CODING_BACKSTOP_MODELS`).
 *
 * `routing.paidModelsAllowed` is decided once per run by `resolveCloudRouting`. A run
 * resumed from state persisted before that field existed falls back to its plan: Free is
 * always closed; a paid plan keeps the routing it started with.
 */
import { isPaidPlan } from '@builderforce/spend-contract';
import { creditRoutingFlags, type CreditRoutingFlags } from '../../credits/creditPolicy';
import type { CloudRouting } from './routing';

export function cloudRunCreditRouting(routing: Pick<CloudRouting, 'effectivePlan' | 'paidModelsAllowed'>): CreditRoutingFlags {
  return creditRoutingFlags({ paidModelsAllowed: routing.paidModelsAllowed ?? isPaidPlan(routing.effectivePlan) });
}
