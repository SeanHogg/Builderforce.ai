/**
 * The `compare-price-review` operation's logic: which competitor price rows must be
 * re-read soon (docs/specs/zero-cost-platform.md §9.1).
 *
 * `competitorPricing.json` lives in `packages/compare-pricing` and ships in the frontend bundle, so the API cannot rewrite it, and
 * `scripts/check-compare-vendor-facts.mjs` (CI) is the enforcement: it fails once a row's `reviewBy`
 * has passed. The operation is therefore a READ: it lists each row due inside the window with its
 * source link, and tells the operator to confirm "unchanged" by editing the row's `observed` and
 * `reviewBy` (or change the price) in a PR. One input (the JSON), one gate (CI), no second store
 * that could disagree with the bundle.
 */
import { COMPETITOR_PRICING } from '@builderforce/compare-pricing';
import { DAY_MS } from '../../domain/shared/time';

/** The fields of a pricing row this operation reads. */
export interface PricingReviewRow {
  key: string;
  source: string;
  observed: string;
  reviewBy: string;
}

export interface DuePriceReview extends PricingReviewRow {
  /** Whole days until `reviewBy` (negative once it has passed). */
  daysLeft: number;
}

/** How far ahead of `reviewBy` the operator is told to re-check. */
export const PRICE_REVIEW_WINDOW_DAYS = 7;

/** `YYYY-MM-DD` as a UTC day, NaN when it is not one. */
function utcDay(value: string): number {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : Number.NaN;
}

/**
 * The rows whose `reviewBy` is within `windowDays` of `now` (or already past), soonest first.
 * A row whose date does not parse is reported as due, never skipped: an unreadable deadline is
 * itself something to look at (CI also fails it).
 */
export function duePriceReviews(
  rows: readonly PricingReviewRow[],
  now: Date,
  windowDays = PRICE_REVIEW_WINDOW_DAYS,
): DuePriceReview[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return rows
    .map((row) => {
      const day = utcDay(row.reviewBy);
      return { ...row, daysLeft: Number.isNaN(day) ? Number.NEGATIVE_INFINITY : Math.round((day - today) / DAY_MS) };
    })
    .filter((row) => row.daysLeft <= windowDays)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.key.localeCompare(b.key));
}

/** The operator's one-line report: each due row with its link, or `null` when nothing is due. */
export function describePriceReviews(due: readonly DuePriceReview[], windowDays = PRICE_REVIEW_WINDOW_DAYS): string | null {
  if (!due.length) return null;
  const list = due
    .map((row) => `${row.key} (reviewBy ${row.reviewBy}${row.daysLeft < 0 ? ', OVERDUE' : ''}) ${row.source}`)
    .join('; ');
  return `${due.length} competitor price row(s) due within ${windowDays} days: ${list}. Re-read each source, then edit the row's observed and reviewBy in packages/compare-pricing/src/competitorPricing.json (or change the price) in a PR.`;
}

/** The shipped rows' review report for `now`. */
export function competitorPriceReviewSummary(now: Date, rows: readonly PricingReviewRow[] = COMPETITOR_PRICING): string | null {
  return describePriceReviews(duePriceReviews(rows, now));
}
