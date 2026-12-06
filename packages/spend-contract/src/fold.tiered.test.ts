import { describe, expect, it } from 'vitest';
import { priceBookFromPrices } from '@builderforce/model-catalog';
import { foldSpendSavings, valueOfSlice, type UsageSlice } from './index.js';

/** Flat $1.25 / $10 per M; the catalog's tier row bills a request past 200K prompt tokens at $2.50 / $15. */
const book = priceBookFromPrices([['google/gemini-2.5-pro', { input: 1.25e-6, output: 1e-5 }]]);

function slice(over: Partial<UsageSlice> = {}): UsageSlice {
  return {
    model: 'google/gemini-2.5-pro', unpriced: false, byo: true, savingsSource: null, savingsEstimated: false,
    prompt: 300_000, completion: 1000, cacheRead: 0, cacheCreation: 0, total: 301_000,
    costMc: 0, calls: 1, cacheCalls: 0,
    savedPrompt: 0, savedCompletion: 0, recallPrompt: 0, savedCostMc: 0,
    trimCalls: 0, recallCalls: 0, rows: 1,
    ...over,
  };
}

describe('regression: the fold values a long-context row at the tiered rate', () => {
  it('a single 300K-prompt BYO call is valued at the above-boundary rate', () => {
    const summary = foldSpendSavings([slice()], book);
    // 300_000 × $2.50/M + 1_000 × $15/M = $0.765 (flat would be $0.385).
    expect(summary.spend.yourKeyUsd).toBeCloseTo(0.765, 6);
  });

  it('prices a slice at its AVERAGE prompt per call: two 150K calls stay under the boundary', () => {
    const summary = foldSpendSavings([slice({ calls: 2 })], book);
    // 300_000 × $1.25/M + 1_000 × $10/M = $0.385.
    expect(summary.spend.yourKeyUsd).toBeCloseTo(0.385, 6);
  });

  it('values the trimmed prompt at the same tiered input rate', () => {
    const value = valueOfSlice(slice({ byo: false, savedPrompt: 10_000 }), book);
    // 10_000 × $2.50/M = $0.025 → 2_500 millicents.
    expect(value.trimMc).toBe(2_500);
  });
});
