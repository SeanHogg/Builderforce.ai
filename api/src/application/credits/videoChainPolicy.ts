/**
 * WHICH video models a clip request may be served from, given the credit policy.
 *
 * A paid plan (or a premium override) WITH credits walks the quality chain; a paid plan at
 * zero credits, and every Free plan, walks the free tier only. A caller-named model is a
 * hint honoured only when it is already in the chain, so naming a paid model never lifts a
 * request onto it. Pinning a paid-ONLY model without credits is refused (402
 * `ai_credits_exhausted`, through `gateAiCredits`) rather than silently served by a
 * different model.
 */
import { isPaidPlan, type PlanLimitRefusalInput, type PlanTier } from '@builderforce/spend-contract';
import { videoModelChainForPlan } from '../llm/videoVendors/registry';
import { gateAiCredits, type CreditPolicy } from './creditPolicy';

export interface VideoChainDecision {
  /** The refusal to answer with, or null to proceed. */
  refusal: PlanLimitRefusalInput | null;
  /** The plan serves from the paid chain (also names the billing product). */
  paid: boolean;
  /** The models to walk, the caller's hint first. */
  chain: string[];
}

export function resolveVideoChain(
  policy: CreditPolicy,
  access: { effectivePlan: PlanTier; premiumOverride: boolean },
  requestedModel: string | undefined,
): VideoChainDecision {
  const paid = (access.premiumOverride || isPaidPlan(access.effectivePlan)) && policy.paidModelsAllowed;
  const planChain = videoModelChainForPlan(paid);
  const freeChain = videoModelChainForPlan(false);
  const pinnedPaidOnly = !!requestedModel
    && videoModelChainForPlan(true).includes(requestedModel)
    && !freeChain.includes(requestedModel);
  const refusal = gateAiCredits(policy, { pinnedPaidModel: pinnedPaidOnly, pinnedByoModel: false }, 0);
  const chain = requestedModel && planChain.includes(requestedModel)
    ? [requestedModel, ...planChain.filter((m) => m !== requestedModel)]
    : planChain;
  return { refusal, paid, chain };
}
