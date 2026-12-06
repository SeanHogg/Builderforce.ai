/**
 * THE API CHARGE — what one `bfk_*` API call costs, as pure integer arithmetic.
 *
 * `chargeFor` (beside this file) registers {@link apiModelLines} as the `api` surface's rule; the
 * numbers come from `apiPriceCard`. The math runs in MILLICENTS and rounds to the wallet's whole
 * cents ONCE, over the call's total, so three small lines (tokens, request fee, savings share) are
 * not each rounded up to a cent — a cheap call would otherwise pay up to three cents of rounding.
 *
 *  - pass-through: the vendor's BILLED cost plus the pass-through fee, plus the per-request fee of
 *    the call's volume tier (floored at a share of the vendor cost);
 *  - router (`builderforce/auto`): the routed model priced like pass-through, plus a share of what
 *    routing saved against the baseline, and the whole token total never above the baseline's own
 *    cost, so routing can only save money;
 *  - BYOK: tokens are the tenant's own: the request fee applies on Free only; the savings share
 *    applies on any plan;
 *  - a call the CALLER broke (a 4xx) pays the request fee only, so a retry flood is never free.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import {
  API_SAVINGS_SHARE_PERCENT,
  MILLICENTS_PER_CENT,
  apiByoRequestFeeMillicents,
  apiRequestFeeMillicents,
  passThroughMillicents,
} from './apiPriceCard';

export type ApiChargeReason = 'tokens' | 'request_fee' | 'savings_share';

/** What the API surface knows about a call beyond the vendor cost. */
export interface ApiCallFacts {
  /** The call's 1-based ordinal in the tenant's calendar month, including this call (the volume tier). */
  requestNumber: number;
  /**
   * Set on a `builderforce/auto` call whose baseline could be priced: what the baseline model would
   * have cost on the call's actual input tokens and the routed output tokens, and what the routed
   * model costs (billed when we paid, list price when the tenant's own key did).
   */
  router?: { baselineCostMillicents: number; routedCostMillicents: number };
  /** The vendor answered 4xx because the request was wrong: only the request fee is charged. */
  callerError?: boolean;
}

export interface ApiModelCall {
  plan: PlanTier;
  /** The call's billed vendor cost (0 when the tenant's own key paid). */
  vendorCostMillicents: number;
  byoFunded: boolean;
  /** Served on a free vendor tier: tokens cost nothing whatever the recorded cost says. */
  freeRoute: boolean;
  api: ApiCallFacts;
}

export interface ApiChargeParts {
  tokens: number;
  requestFee: number;
  savingsShare: number;
}

const whole = (n: number): number => Math.max(0, Math.round(Number.isFinite(n) ? n : 0));

/** The call's three prices in millicents, with the router's baseline cap already applied. */
export function apiChargeParts(call: ApiModelCall): ApiChargeParts {
  const cost = call.byoFunded ? 0 : whole(call.vendorCostMillicents);
  const requestFee = call.byoFunded
    ? apiByoRequestFeeMillicents(call.plan)
    : apiRequestFeeMillicents(call.api.requestNumber, cost);
  if (call.api.callerError) return { tokens: 0, requestFee, savingsShare: 0 };

  let tokens = call.byoFunded || call.freeRoute ? 0 : passThroughMillicents(cost);
  const router = call.api.router;
  if (!router || whole(router.baselineCostMillicents) <= 0) {
    return { tokens, requestFee, savingsShare: 0 };
  }

  const baseline = whole(router.baselineCostMillicents);
  const saved = Math.max(0, baseline - whole(router.routedCostMillicents));
  let savingsShare = Math.floor((saved * API_SAVINGS_SHARE_PERCENT) / 100);
  // The total never exceeds the baseline model's own cost (plus the request fee): the share gives
  // way first, then the tokens themselves.
  if (tokens + savingsShare > baseline) {
    savingsShare = Math.max(0, baseline - tokens);
    tokens = Math.min(tokens, baseline);
  }
  return { tokens, requestFee, savingsShare };
}

export interface ApiChargeLine { reason: ApiChargeReason; amountMinor: number }

/**
 * Round the parts to whole cents so the lines add up to the total rounded UP once: line `i` is the
 * cumulative ceiling after it minus the cumulative ceiling before it. The total is therefore the
 * millicent total rounded up once, so a router ceiling that holds in millicents holds in cents too.
 */
export function allocateCents(
  parts: ReadonlyArray<{ reason: ApiChargeReason; millicents: number }>,
): ApiChargeLine[] {
  const lines: ApiChargeLine[] = [];
  let cumulative = 0;
  let previousCents = 0;
  for (const part of parts) {
    cumulative += whole(part.millicents);
    const cents = Math.ceil(cumulative / MILLICENTS_PER_CENT);
    if (cents > previousCents) lines.push({ reason: part.reason, amountMinor: cents - previousCents });
    previousCents = cents;
  }
  return lines;
}

/** The `api_usd` lines of one API model call, in whole cents. */
export function apiModelLines(call: ApiModelCall): ApiChargeLine[] {
  const parts = apiChargeParts(call);
  return allocateCents([
    { reason: 'tokens', millicents: parts.tokens },
    { reason: 'request_fee', millicents: parts.requestFee },
    { reason: 'savings_share', millicents: parts.savingsShare },
  ]);
}

/**
 * The cents to set aside BEFORE the vendor call: the call's worst case, never below one cent when
 * the platform's own key serves it. `maxCostMillicents` is the list-price cost of the prompt plus
 * `max_tokens` output on the model the hold is sized on — the pinned model, or the baseline when
 * the router chooses (the router's total is capped at it). Returns 0 when nothing can be charged
 * (a paid-plan BYOK call that is not routed), so such a call needs no hold.
 */
export function apiHoldCents(input: {
  plan: PlanTier;
  requestNumber: number;
  maxCostMillicents: number;
  byoFunded: boolean;
  routerRequested: boolean;
}): number {
  const cost = whole(input.maxCostMillicents);
  if (input.byoFunded) {
    const share = input.routerRequested ? Math.floor((cost * API_SAVINGS_SHARE_PERCENT) / 100) : 0;
    return Math.ceil((apiByoRequestFeeMillicents(input.plan) + share) / MILLICENTS_PER_CENT);
  }
  const worst = passThroughMillicents(cost) + apiRequestFeeMillicents(input.requestNumber, cost);
  return Math.max(1, Math.ceil(worst / MILLICENTS_PER_CENT));
}

/** What routing saved against the baseline on this call, in millicents (0 when none). */
export function routerSavedMillicents(router: ApiCallFacts['router']): number {
  if (!router) return 0;
  return Math.max(0, whole(router.baselineCostMillicents) - whole(router.routedCostMillicents));
}
