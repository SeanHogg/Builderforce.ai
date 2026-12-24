/**
 * THE CREDIT POLICY — what a tenant's credit balance lets its calls do, decided once.
 *
 * Auto (the free vendor tiers) is the whole AI allowance on Free and the fallback on paid
 * plans once credits run out; paid models are what credits buy. So the balance decides ONE
 * thing, the ROUTE: with credits a paid plan may route to paid models; without them (and
 * always on Free) the route is free-tier only and never overflows into a paid model. An
 * explicit pin of a paid model at zero is refused with 402 `ai_credits_exhausted`
 * (`gateAiCredits`), because routing it elsewhere would silently serve a different model.
 *
 * Pure: the caller reads the balance. A superadmin (or an account with an unlimited-usage
 * override) is unmetered — never gated, never debited.
 */
import { computeCostMillicents, isPaidPlan, type PlanLimitRefusalInput, type PlanTier } from '@builderforce/spend-contract';
import { creditsForVendorCostMillicents } from '../pricing/apiPriceCard';
import { aiCreditsExhausted, byoFeeUnfunded } from './creditRefusals';

export interface CreditPolicyInput {
  plan: PlanTier;
  /** Unspent, unexpired credits net of live holds. */
  balance: number;
  /** A superadmin or an unlimited-usage override: outside the wallet entirely. */
  unmetered: boolean;
}

export interface CreditPolicy {
  plan: PlanTier;
  balance: number;
  unmetered: boolean;
  /** Operator-funded paid models may serve this tenant's unpinned calls. */
  paidModelsAllowed: boolean;
  /** Route to free vendor tiers only (Auto). */
  autoOnly: boolean;
  /** The funded paid-overflow backstop is closed. */
  disablePaidOverflow: boolean;
}

/** The two proxy options a credit decision contributes to an operator-funded route. */
export type CreditRoutingFlags = Pick<CreditPolicy, 'autoOnly' | 'disablePaidOverflow'>;

/**
 * THE routing half of the policy: what `llmProxyForPlan` must be told so a caller that
 * may not spend operator money never reaches a paid model (the premium fallback chain or
 * the funded backstop). Every operator-funded proxy spreads this — never hand-written
 * `{ disablePaidOverflow: true }` literals.
 */
export function creditRoutingFlags(policy: Pick<CreditPolicy, 'paidModelsAllowed'>): CreditRoutingFlags {
  return { autoOnly: !policy.paidModelsAllowed, disablePaidOverflow: !policy.paidModelsAllowed };
}

export function creditPolicy(input: CreditPolicyInput): CreditPolicy {
  const paidModelsAllowed = input.unmetered || (isPaidPlan(input.plan) && input.balance > 0);
  return {
    plan: input.plan,
    balance: input.balance,
    unmetered: input.unmetered,
    paidModelsAllowed,
    ...creditRoutingFlags({ paidModelsAllowed }),
  };
}

/** A call nobody funds — no plan, no wallet (an internal utility on the operator's free pool): never paid-allowed. */
export function unfundedCreditPolicy(): CreditPolicy {
  return creditPolicy({ plan: 'free', balance: 0, unmetered: false });
}

/** An anonymous guest is unfunded. */
export function guestCreditPolicy(): CreditPolicy {
  return unfundedCreditPolicy();
}

/** What a request pins, as the gate sees it. */
export interface CreditGateRequest {
  /** The caller pinned an operator-funded paid model (a premium selection). */
  pinnedPaidModel: boolean;
  /** The caller pinned a model served by the tenant's own provider account. */
  pinnedByoModel: boolean;
}

/**
 * The refusal for a request this tenant cannot fund, or null to proceed. A BYO call on Free
 * needs the one-credit fee; a pinned paid model needs credits; everything else runs (an
 * unpinned call is routed by {@link creditPolicy}).
 */
export function gateAiCredits(policy: CreditPolicy, request: CreditGateRequest, byoFee: number): PlanLimitRefusalInput | null {
  if (policy.unmetered) return null;
  if (request.pinnedByoModel) {
    return byoFee > 0 && policy.balance < byoFee ? byoFeeUnfunded(policy.plan) : null;
  }
  if (request.pinnedPaidModel && !policy.paidModelsAllowed) {
    return aiCreditsExhausted(policy.plan, { used: 0, limit: policy.balance });
  }
  return null;
}

/** USD per token, as the price book gives it. */
export interface TokenPricing { prompt: number; completion: number }

/**
 * Credits to set aside before a paid call: the prompt plus the full `max_tokens` output at
 * list price, never below one credit (a paid call can always cost at least that).
 */
export function holdCreditsFor(input: { promptTokens: number; maxTokens: number; pricing: TokenPricing | undefined }): number {
  const cost = computeCostMillicents(input.pricing, {
    promptTokens: Math.max(0, input.promptTokens),
    completionTokens: Math.max(0, input.maxTokens),
    totalTokens: Math.max(0, input.promptTokens) + Math.max(0, input.maxTokens),
  });
  return Math.max(1, creditsForVendorCostMillicents(cost));
}
