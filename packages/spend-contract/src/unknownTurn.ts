/**
 * What a turn whose model has no known price counts for. A turn with no price is never FREE: it is counted at one conservative
 * rate, declared here and nowhere else, so every meter (the workforce ledger, a run's own meter) reads the same arithmetic.
 * The rate is deliberately the top of the market, so an unknown model can only make a budget stop sooner, never later.
 *
 * This is NOT customer billing: `computeCostMillicents` (cost.ts) still returns 0 for an unknown price; this is a spend LIMIT.
 */
import { MILLICENTS_PER_USD } from './cost.js';

/** The USD per million tokens an unpriced turn is counted at: above every model the gateway routes today. */
export const UNKNOWN_PRICE_USD_PER_MTOK = 75;

/** The tokens an unpriced turn is counted as when its usage reports none (a turn is never zero tokens). */
export const UNKNOWN_TURN_TOKENS = 2_000;

/** The millicents an unpriced turn counts for: its `tokens` at {@link UNKNOWN_PRICE_USD_PER_MTOK}, else {@link UNKNOWN_TURN_TOKENS}. Always at least 1. */
export function unknownTurnEstimateMc(tokens: number | undefined): number {
  const reported = typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? tokens : UNKNOWN_TURN_TOKENS;
  return Math.max(1, Math.ceil((reported / 1_000_000) * UNKNOWN_PRICE_USD_PER_MTOK * MILLICENTS_PER_USD));
}
