/**
 * The unit costs the margin overview prices our own usage with. ONE module, so a vendor price change
 * is one edit and the overview never carries a rate of its own. These are estimates of what the
 * platform pays; revenue always comes from the published pricing document, never from here.
 */
import { MILLICENTS_PER_CENT } from '@builderforce/spend-contract';
import { CONTAINER_VENDOR_MILLICENTS_PER_MINUTE } from '../pricing/apiPriceCard';

/** The target gross margin every paid plan is held to (docs/specs/zero-cost-platform.md §0). */
export const TARGET_MARGIN_PCT = 70;

/** Card processing: 2.9% of the charge plus a fixed 30 cents per charge. */
export const PAYMENT_FEE_RATE = 0.029;
export const PAYMENT_FEE_FIXED_CENTS = 30;

/**
 * Cloudflare Containers, in cents per billable minute: the §1.2 `standard-1` rate the price card
 * charges overage minutes against (`CONTAINER_VENDOR_MILLICENTS_PER_MINUTE`), so the margin and
 * the credit debit read ONE number.
 */
export const CONTAINER_CENTS_PER_MINUTE = CONTAINER_VENDOR_MILLICENTS_PER_MINUTE / MILLICENTS_PER_CENT;

/**
 * Neon storage, in cents per GB-month. The GB is the provider's decimal billing GB (1e9 bytes), not the plan unit:
 * plan ceilings are binary bytes since 2026-12-16.
 */
export const STORAGE_CENTS_PER_GB_MONTH = 35;

/** The longest `tenantsBelowTarget` list returned, worst margin first. */
export const MAX_TENANTS_BELOW_TARGET = 50;
