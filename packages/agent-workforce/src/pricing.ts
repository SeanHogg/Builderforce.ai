/**
 * What a turn counts for when its model has no known price. A turn with no price is never FREE: it is counted at one
 * conservative rate, declared here and nowhere else, and flagged (`run.event.priceUnknown`, `WorkforceStatus.priceUnknown`)
 * so the world can say the spend is an estimate. The rate is deliberately the top of the market, so an unknown model can
 * only make the workforce stop sooner, never later.
 */

/** Millicents per USD (a millicent is 1/1000 of a cent). */
export const MC_PER_USD = 100_000;

/** The USD per million tokens an unpriced turn is counted at: above every model the gateway routes today. */
export const UNKNOWN_PRICE_USD_PER_MTOK = 75;

/** The tokens an unpriced turn is counted as when its usage reports none (a turn is never zero tokens). */
export const UNKNOWN_TURN_TOKENS = 2_000;

/** What a turn's usage reports of its size; every field optional (an unknown model often reports nothing). */
export interface TurnTokens {
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * A price book as pricing reads it: USD per TOKEN (the model catalog's unit), through the catalog's TIERED lookup
 * (`tieredPriceOf`: direct-vendor ids and long-context tiers resolved); structural, so this package imports no catalog.
 */
export interface PriceLookup {
  tieredPriceOf(model: string): { input: number; output: number; priceTiers?: readonly { input: number; output: number }[] | undefined } | undefined;
}

/** The most expensive allowed model's price, USD per token. */
export interface CeilingRate {
  input: number;
  output: number;
}

/**
 * The role's CEILING price: the most expensive (input + output) of the allowed models that the book prices, counting a model's
 * long-context tiers (the whole call bills at a tier's rates once its input passes the boundary). Absent when there
 * is no allowlist, no book, or none of the allowed models is priced: then {@link UNKNOWN_PRICE_USD_PER_MTOK} applies.
 */
export function ceilingRate(models: readonly string[] | undefined, book: PriceLookup | undefined): CeilingRate | undefined {
  if (!models || models.length === 0 || !book) return undefined;
  let best: CeilingRate | undefined;
  for (const model of models) {
    const price = book.tieredPriceOf(model);
    if (!price || !(price.input >= 0) || !(price.output >= 0)) continue;
    // A long-context request bills the WHOLE call at a tier's rates, so the ceiling is the dearest of the flat rate and every tier.
    for (const rate of [price, ...(price.priceTiers ?? [])]) {
      if (!(rate.input >= 0) || !(rate.output >= 0)) continue;
      if (!best || rate.input + rate.output > best.input + best.output) best = { input: rate.input, output: rate.output };
    }
  }
  return best;
}

/** What a turn's usage carries that pricing reads. */
export interface TurnUsage extends TurnTokens {
  pricedMc?: number;
}

/** One turn's charge: millicents, and whether they are an estimate (the turn had no known price). */
export interface TurnCharge {
  mc: number;
  estimated: boolean;
}

/**
 * What one turn counts for. A known price is never overridden; any other turn is counted at the role's
 * ceiling price ({@link ceilingRate}) else the declared fallback, and is an estimate. (No on-device turn reaches the
 * workforce: its relay is the cloud gateway, which cannot reach a local model, so there is no "free" branch.) A turn with no usage counts
 * {@link UNKNOWN_TURN_TOKENS}. The ONE arithmetic the day ledger and a run's own meter both use.
 */
export function turnCharge(usage: TurnUsage | undefined, ceiling?: CeilingRate): TurnCharge {
  if (usage?.pricedMc !== undefined) return { mc: usage.pricedMc, estimated: false };
  if (!ceiling) return { mc: unknownTurnMc(usage), estimated: true };
  const input = usage?.inputTokens ?? 0;
  const output = usage?.outputTokens ?? 0;
  const usd = input + output > 0 ? input * ceiling.input + output * ceiling.output : UNKNOWN_TURN_TOKENS * Math.max(ceiling.input, ceiling.output);
  return { mc: Math.max(1, Math.ceil(usd * MC_PER_USD - 1e-6)), estimated: true };
}

/** The millicents an unpriced turn counts for: its tokens at {@link UNKNOWN_PRICE_USD_PER_MTOK}, else {@link UNKNOWN_TURN_TOKENS}. Always above zero. */
export function unknownTurnMc(usage?: TurnTokens): number {
  const reported = (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
  const tokens = reported > 0 ? reported : UNKNOWN_TURN_TOKENS;
  return Math.max(1, Math.ceil((tokens / 1_000_000) * UNKNOWN_PRICE_USD_PER_MTOK * MC_PER_USD));
}
