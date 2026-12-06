/**
 * The unit costs the margin overview prices our own usage with. ONE module, so a vendor price change
 * is one edit and the overview never carries a rate of its own. These are estimates of what the
 * platform pays; revenue always comes from the published pricing document, never from here.
 */

/** The target gross margin every paid plan is held to (docs/specs/zero-cost-platform.md §0). */
export const TARGET_MARGIN_PCT = 70;

/** Card processing: 2.9% of the charge plus a fixed 30 cents per charge. */
export const PAYMENT_FEE_RATE = 0.029;
export const PAYMENT_FEE_FIXED_CENTS = 30;

/** Cloudflare Containers, blended across instance sizes, in cents per billable minute. */
export const CONTAINER_CENTS_PER_MINUTE = 0.1;

/** Neon storage, in cents per GB-month (1 GB = 1e9 bytes, the unit the plan ceiling uses). */
export const STORAGE_CENTS_PER_GB_MONTH = 35;

/** The longest `tenantsBelowTarget` list returned, worst margin first. */
export const MAX_TENANTS_BELOW_TARGET = 50;
