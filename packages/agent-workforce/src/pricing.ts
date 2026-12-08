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

/** The millicents an unpriced turn counts for: its tokens at {@link UNKNOWN_PRICE_USD_PER_MTOK}, else {@link UNKNOWN_TURN_TOKENS}. Always above zero. */
export function unknownTurnMc(usage?: TurnTokens): number {
  const reported = (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
  const tokens = reported > 0 ? reported : UNKNOWN_TURN_TOKENS;
  return Math.max(1, Math.ceil((tokens / 1_000_000) * UNKNOWN_PRICE_USD_PER_MTOK * MC_PER_USD));
}
