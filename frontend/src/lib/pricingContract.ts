import type { PlanTier } from '@builderforce/spend-contract';
import { apiRequest } from './apiClient';

/**
 * The typed client for `GET /api/pricing`: the ONE document the pricing page's
 * comparison table, its JSON-LD offers and every "what does my plan include"
 * line read. Prices and limits are numbers owned by the API (`PlanLimits`); the
 * catalogs hold only labels and ICU formats, so a plan change never needs a
 * copy edit.
 *
 * Money is in minor units (cents). `limits[].key` is a `PlanLimits` field name;
 * `value` is a number (`-1` = unlimited) or a boolean for a feature flag.
 */
export interface PricingContractLimit {
  key: string;
  value: number | boolean;
  unit: string;
}

export interface PricingContractPlan {
  tier: PlanTier;
  prices: {
    monthlyCents: number;
    yearlyCents: number;
    perSeat: boolean;
    minimumSeats: number;
  };
  limits: PricingContractLimit[];
}

/** What one unit of work costs in AI credits, so a credit grant can be shown as examples. */
export interface PricingCreditExamples {
  imageCredits: number;
  videoSecondCredits: number;
  typicalChatTurnCredits: number;
}

export interface PricingContract {
  plans: PricingContractPlan[];
  creditExamples: PricingCreditExamples;
  effectiveFrom: string;
}

/** Currency of the contract's cents. The API prices in one currency. */
export const PRICING_CONTRACT_CURRENCY = 'USD';

let request: Promise<PricingContract> | null = null;

/** One in-browser request shared by every surface that reads plan limits. */
export function fetchPricingContract(): Promise<PricingContract> {
  if (!request) {
    request = apiRequest<PricingContract>('/api/pricing', { auth: 'none' })
      .catch((error) => { request = null; throw error; });
  }
  return request;
}

/** Test seam and post-publish refresh: drop the shared in-flight/cached request. */
export function resetPricingContractRequest(): void {
  request = null;
}

export function planOf(contract: PricingContract, tier: PlanTier): PricingContractPlan | undefined {
  return contract.plans.find((plan) => plan.tier === tier);
}

export function limitOf(plan: PricingContractPlan | undefined, key: string): PricingContractLimit | undefined {
  return plan?.limits.find((limit) => limit.key === key);
}
