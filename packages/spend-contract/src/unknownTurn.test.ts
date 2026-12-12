import { describe, expect, it } from 'vitest';
import { computeCostMillicents } from './cost.js';
import { UNKNOWN_PRICE_USD_PER_MTOK, UNKNOWN_TURN_TOKENS, unknownTurnEstimateMc } from './unknownTurn.js';

describe('unknownTurnEstimateMc', () => {
  it('counts the reported tokens at the declared rate', () => {
    expect(unknownTurnEstimateMc(1_000_000)).toBe(UNKNOWN_PRICE_USD_PER_MTOK * 100_000);
  });

  it('counts a turn that reports no tokens at the default size, never zero', () => {
    const expected = Math.ceil((UNKNOWN_TURN_TOKENS / 1_000_000) * UNKNOWN_PRICE_USD_PER_MTOK * 100_000);
    expect(unknownTurnEstimateMc(undefined)).toBe(expected);
    expect(unknownTurnEstimateMc(0)).toBe(expected);
    expect(unknownTurnEstimateMc(Number.NaN)).toBe(expected);
    expect(unknownTurnEstimateMc(-5)).toBe(expected);
  });

  it('is always at least one millicent', () => {
    expect(unknownTurnEstimateMc(1)).toBeGreaterThanOrEqual(1);
  });

  it('regression: customer billing is untouched (an unknown price still bills 0)', () => {
    expect(computeCostMillicents('no-such-model-xyz', { inputTokens: 1000, outputTokens: 1000 } as never)).toBe(0);
  });
});
