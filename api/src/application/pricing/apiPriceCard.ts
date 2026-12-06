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
