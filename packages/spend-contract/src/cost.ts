/**
 * THE price of one call's tokens — the rule the api's usage ledger stamps a row's cost
 * with, and the one a device prices its own calls with when nothing else can (PRD 36:
 * a VS Code chat's spend, offline). Declared once, here, so the figure a chat shows on
 * the device and the figure the ledger records for the same call are the same arithmetic.
 *
 * Money is in MILLICENTS (1/100000 USD) — the unit every spend column is stored in, so a
 * sub-cent call never rounds to zero.
 */

/** 1 US dollar = 100,000 millicents. */
export const MILLICENTS_PER_USD = 100_000;

/**
 * A median agent turn's tokens — what an AVOIDED call (a deterministic answer, which
 * produced nothing a model would have read or written) is estimated at. An estimate,
 * recorded as one (`savingsEstimated`), never a measured figure.
 */
export const MEDIAN_TURN_TOKENS = Object.freeze({ prompt: 6_000, completion: 400 });

/** 1 US cent = 1,000 millicents. */
export const MILLICENTS_PER_CENT = 1_000;

/** Convert a millicents amount to USD. Nullish → 0. */
export function millicentsToUsd(millicents: number | null | undefined): number {
  return Number(millicents ?? 0) / MILLICENTS_PER_USD;
}

/** Convert a USD amount to whole millicents (rounded). Nullish → 0. */
export function usdToMillicents(usd: number | null | undefined): number {
  return Math.round(Number(usd ?? 0) * MILLICENTS_PER_USD);
}

/** Millicents as a fixed-decimal USD string with no symbol ("1.25"). Nullish → "0.00". */
export function millicentsToUsdString(millicents: number | null | undefined, digits = 2): string {
  return millicentsToUsd(millicents).toFixed(digits);
}

/** Millicents as a USD string for an input field: whole dollars drop the ".00" ("5", "5.25"). */
export function millicentsToUsdInput(millicents: number | null | undefined): string {
  return millicentsToUsdString(millicents).replace(/\.00$/, '');
}

/** Integer cents as a fixed-decimal string with no symbol ("12.34") — the shape payment and
 *  ad-network APIs and form fields take. Nullish → "0.00". */
export function centsToDecimalString(cents: number | null | undefined): string {
  return (Number(cents ?? 0) / 100).toFixed(2);
}

/** Convert millicents to whole cents. `round` picks the rounding (default nearest; `ceil`
 *  for a charge that must never under-bill). Nullish → 0. */
export function millicentsToCents(
  millicents: number | null | undefined,
  round: 'round' | 'ceil' | 'floor' = 'round',
): number {
  return Math[round](Number(millicents ?? 0) / MILLICENTS_PER_CENT);
}

/** Cache-tier multipliers relative to the base input (prompt) price. cache_read is billed
 *  ~0.1× input, cache_creation ~1.25× — both are subsets of `promptTokens`. */
export const CACHE_READ_MULTIPLIER = 0.1;
export const CACHE_CREATION_MULTIPLIER = 1.25;

/** The token counts one call reports. Cache tiers are subsets of `promptTokens`. */
export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
}

/**
 * What a call cost at `pricing` (USD per token), in millicents, with the cache tiers
 * discounted. Zero when there is no price. Pure.
 */
export function computeCostMillicents(
  pricing: { prompt: number; completion: number } | undefined,
  usage: TokenUsage,
): number {
  if (!pricing) return 0;
  const cacheRead = usage.cacheReadTokens ?? 0;
  const cacheCreation = usage.cacheCreationTokens ?? 0;
  const fullPrompt = Math.max(0, usage.promptTokens - cacheRead - cacheCreation);
  const usd =
    fullPrompt * pricing.prompt +
    cacheRead * pricing.prompt * CACHE_READ_MULTIPLIER +
    cacheCreation * pricing.prompt * CACHE_CREATION_MULTIPLIER +
    usage.completionTokens * pricing.completion;
  return usdToMillicents(usd);
}
