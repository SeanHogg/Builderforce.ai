/**
 * THE PRICE CARD — the constants and the plan rules every charge reads, once.
 *
 * `chargeFor` (beside this file) turns one call into charge lines; the numbers it uses and
 * the one rule about who pays the BYO service fee live here, so the in-app credit debit, the
 * API debit (Phase 7), the pricing page and the at-zero wall all read the same facts and no
 * other code branches on "free and BYO".
 *
 * Money moves as WHOLE numbers of the wallet's own unit (a credit, an `api_usd` minor unit).
 * A debit rounds UP: a fractional price rounded down bills every call below its cost, a
 * loss that grows exactly with usage. All arithmetic here is on integer millicents so a
 * decimal like 0.30 never produces a float that ceils one credit too high.
 */
import type { PlanTier } from '@builderforce/spend-contract';

/** One credit is worth a cent of retail price. Retail cents per credit. */
export const CREDIT_RETAIL_CENTS = 1;

/** The share of a credit's retail price that is vendor cost: the rest is the margin by construction. */
export const VENDOR_COST_SHARE_PERCENT = 30;

/** Millicents (1/1000 cent) of vendor cost that one credit retails for. */
export const VENDOR_MILLICENTS_PER_CREDIT = (CREDIT_RETAIL_CENTS * 1_000 * VENDOR_COST_SHARE_PERCENT) / 100;

/** What one container minute costs us, in millicents. */
export const CONTAINER_VENDOR_MILLICENTS_PER_MINUTE = 123;

/** Credits charged for one BYO-served model call on the plans that pay the service fee. */
export const BYO_SERVICE_FEE_CREDITS = 1;

/** Credits for `vendorCostMillicents` of vendor cost: `ceil(cost / share / one credit)`, never below cost. */
export function creditsForVendorCostMillicents(vendorCostMillicents: number): number {
  const cost = Math.max(0, Math.round(Number.isFinite(vendorCostMillicents) ? vendorCostMillicents : 0));
  return Math.ceil(cost / VENDOR_MILLICENTS_PER_CREDIT);
}

/** Credits for container minutes past the plan allowance, by the same rule. */
export function creditsForContainerMinutes(minutes: number): number {
  const whole = Math.max(0, Math.ceil(Number.isFinite(minutes) ? minutes : 0));
  return creditsForVendorCostMillicents(whole * CONTAINER_VENDOR_MILLICENTS_PER_MINUTE);
}

/**
 * The BYO service fee, in credits, for a plan. The vendor bills the tenant for its own
 * tokens; this is what we charge for the platform around them. Only Free pays it — a paid
 * plan's fee already covers that platform use, so charging again would double-bill.
 */
export function byoServiceFee(plan: PlanTier): number {
  return plan === 'free' ? BYO_SERVICE_FEE_CREDITS : 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// THE API SURFACE (zero-cost-platform §8.2). The `api_usd` wallet holds whole US CENTS; every
// price below is in MILLICENTS (1/1000 cent) so a tier of 0.2¢ and a 5.5% markup are exact
// integers, and the one round-up to cents happens in `apiCharge.ts`, once per call.
// ─────────────────────────────────────────────────────────────────────────────

/** Millicents in one cent — the `api_usd` minor unit. */
export const MILLICENTS_PER_CENT = 1_000;

/** Millicents in one US dollar. */
export const MILLICENTS_PER_USD = 100_000;

/** The fee OpenRouter takes on credit purchases, passed on at cost, in basis points. */
export const API_PASS_THROUGH_FEE_BPS = 550;

/** The share of what routing saved against the baseline that the router keeps, in percent. */
export const API_SAVINGS_SHARE_PERCENT = 25;

/** Each volume tier's fee is at least this share of the call's vendor cost, in basis points. */
export const API_FEE_MIN_SHARE_OF_VENDOR_COST_BPS = 50;

/** The smallest top-up, in `api_usd` cents. */
export const API_MIN_TOP_UP_CENTS = 1_000;

/**
 * Requests per minute a key may send to a FREE model when it states no `rpm` of its own (spec §8.2:
 * free models are rate-limited per key). A paid model is bounded by the wallet, not by this.
 */
export const API_FREE_MODEL_DEFAULT_KEY_RPM = 60;

/** The per-minute ceiling on a key's free-model calls: its own `rpm` when set, else the published default. */
export function freeModelKeyRpm(keyRpm: number | null | undefined): number {
  return typeof keyRpm === 'number' && keyRpm > 0 ? keyRpm : API_FREE_MODEL_DEFAULT_KEY_RPM;
}

/**
 * The per-request fee, by calendar-month request count. `fromRequests` is the count a tenant has
 * ALREADY made in the month before the tier applies, so a tier starts on the request after it.
 * Ascending; the last matching tier wins.
 */
export const API_VOLUME_TIERS: ReadonlyArray<{ fromRequests: number; feeMillicents: number }> = [
  { fromRequests: 0, feeMillicents: 1_000 },
  { fromRequests: 100_000, feeMillicents: 500 },
  { fromRequests: 1_000_000, feeMillicents: 200 },
];

/** The request fee of the base tier — also what a Free-plan BYO call pays. */
export const API_REQUEST_FEE_MILLICENTS = API_VOLUME_TIERS[0]!.feeMillicents;

/** The request fee a BYO-funded call pays: the base fee on Free, nothing on a paid plan. */
export function apiByoRequestFeeMillicents(plan: PlanTier): number {
  return plan === 'free' ? API_REQUEST_FEE_MILLICENTS : 0;
}

/** Pass-through price of `vendorCostMillicents`: billed cost plus the 5.5%, rounded up. */
export function passThroughMillicents(vendorCostMillicents: number): number {
  const cost = Math.max(0, Math.round(Number.isFinite(vendorCostMillicents) ? vendorCostMillicents : 0));
  return Math.ceil((cost * (10_000 + API_PASS_THROUGH_FEE_BPS)) / 10_000);
}

/**
 * The per-request fee of the `requestNumber`-th call of the calendar month (1-based), floored at
 * 0.5% of the call's vendor cost so a frontier call never runs at a loss on a cheap tier.
 */
export function apiRequestFeeMillicents(requestNumber: number, vendorCostMillicents: number): number {
  const already = Math.max(0, Math.floor(requestNumber) - 1);
  let tierFee = API_VOLUME_TIERS[0]!.feeMillicents;
  for (const tier of API_VOLUME_TIERS) if (already >= tier.fromRequests) tierFee = tier.feeMillicents;
  const cost = Math.max(0, Math.round(Number.isFinite(vendorCostMillicents) ? vendorCostMillicents : 0));
  const floor = Math.ceil((cost * API_FEE_MIN_SHARE_OF_VENDOR_COST_BPS) / 10_000);
  return Math.max(tierFee, floor);
}

/** The card as data, for `GET /api/pricing/api` and the pricing tab — no number is typed anywhere else. */
export interface ApiPriceCardView {
  passThroughFeePct: number;
  requestFeeCents: number;
  volumeTiers: Array<{ fromRequests: number; feeCents: number; minPctOfVendorCost: number }>;
  savingsSharePct: number;
  minimumTopUpCents: number;
  /** Default per-key requests per minute on free models, for a key with no `rpm` of its own. */
  freeModelKeyRpm: number;
  byo: { freeRequestFeeCents: number; paidRequestFeeCents: number };
}

export function apiPriceCardView(): ApiPriceCardView {
  return {
    passThroughFeePct: API_PASS_THROUGH_FEE_BPS / 100,
    requestFeeCents: API_REQUEST_FEE_MILLICENTS / MILLICENTS_PER_CENT,
    volumeTiers: API_VOLUME_TIERS.map((tier) => ({
      fromRequests: tier.fromRequests,
      feeCents: tier.feeMillicents / MILLICENTS_PER_CENT,
      minPctOfVendorCost: API_FEE_MIN_SHARE_OF_VENDOR_COST_BPS / 100,
    })),
    savingsSharePct: API_SAVINGS_SHARE_PERCENT,
    minimumTopUpCents: API_MIN_TOP_UP_CENTS,
    freeModelKeyRpm: API_FREE_MODEL_DEFAULT_KEY_RPM,
    byo: {
      freeRequestFeeCents: apiByoRequestFeeMillicents('free') / MILLICENTS_PER_CENT,
      paidRequestFeeCents: apiByoRequestFeeMillicents('pro') / MILLICENTS_PER_CENT,
    },
  };
}
