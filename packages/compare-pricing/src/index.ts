/**
 * The competitor price data: `competitorPricing.json`, bundled statically (no request), one row
 * per vendor, every number with its source and the date it was observed.
 *
 * This is the competitor half of every price comparison. Builderforce's own half is read live from
 * `GET /api/pricing` and `GET /api/pricing/api`, so a Builderforce number is never typed anywhere.
 * `frontend/scripts/check-compare-vendor-facts.mjs` fails CI once a row's `reviewBy` has passed, and
 * the api's `compare-price-review` operation lists the rows that are about to expire.
 */
import pricing from './competitorPricing.json';

/** How a vendor meters usage. The catalog carries a label and a metering line for each. */
export const PRICING_UNITS = ['dollar-credits', 'credits', 'tokens', 'quota', 'requests', 'markup-percent'] as const;
export type PricingUnit = (typeof PRICING_UNITS)[number];

/** What a gateway's `markupPercent` is charged on. */
export type MarkupBasis = 'tokens' | 'credit-purchases' | 'unified-credits';

/** What a gateway's free allowance is counted in. The catalog carries one line for each (`compare.pricing.freeAllowance.<basis>`). */
export const FREE_ALLOWANCE_BASES = ['usd-month', 'free-model-requests-day'] as const;
export type FreeAllowanceBasis = (typeof FREE_ALLOWANCE_BASES)[number];

/** What a gateway gives away before it charges: dollars of usage a month, or requests to its free models a day. */
export interface FreeAllowance {
  amount: number;
  basis: FreeAllowanceBasis;
}

export interface CompetitorPricingRow {
  /** The vendor's comparison column key (`COMPARE_ARENAS`). */
  key: string;
  /** Absent for a vendor whose price is not a monthly subscription (a gateway, a custom quote). */
  entryMonthlyUsd?: number;
  entryYearlyMonthlyUsd?: number;
  teamSeatMonthlyUsd?: number;
  teamMinimum?: number;
  unit: PricingUnit;
  /** Vendor-stated terms, in the source's language. */
  includedNote?: string;
  markupPercent?: number;
  /** Says which gateway row `markupPercent` belongs to. */
  markupBasis?: MarkupBasis;
  /** A gateway's free allowance, when its pricing page states one. */
  freeAllowance?: FreeAllowance;
  /** The vendor's pricing page. */
  source: string;
  /** ISO calendar date the price was read. */
  observed: string;
  reviewer: string;
  /** ISO calendar date the price must be re-read by. */
  reviewBy: string;
}

export const COMPETITOR_PRICING: readonly CompetitorPricingRow[] = pricing as CompetitorPricingRow[];

/** The pricing row for one vendor column, or `undefined` when none was researched. */
export function pricingRowFor(key: string, rows: readonly CompetitorPricingRow[] = COMPETITOR_PRICING): CompetitorPricingRow | undefined {
  return rows.find((row) => row.key === key);
}
