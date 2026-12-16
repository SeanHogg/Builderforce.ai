/**
 * Zero-cost platform G10 / bug #2 — the device prices a call with the SAME lookup the ledger does: the call's
 * prompt size picks the long-context tier, and a `direct/<vendor>/<model>` id resolves to its catalog price whoever
 * funds the call. A PLATFORM row used to read the flat `priceOf`, so a long-context call was under-recorded and a
 * `direct/…` id priced $0.
 */
import { describe, expect, it } from 'vitest';
import { priceBookFromPrices } from '@builderforce/model-catalog';
import { callCostOrUnknown } from './callCost';

const book = priceBookFromPrices([
  ['minimax/minimax-m2.7', { input: 4e-7, output: 2.2e-6 }],
  // Flat $1.25 / $10 per M; the catalog's tier row bills a request past 200K prompt tokens at $2.50 / $15.
  ['google/gemini-2.5-pro', { input: 1.25e-6, output: 1e-5 }],
]);

describe('regression: callCostOrUnknown prices a platform call by the shared tiered lookup', () => {
  it('prices a platform `direct/<vendor>/<model>` call at its catalog price, not $0 and not unknown', () => {
    const mc = callCostOrUnknown('direct/minimax/MiniMax-M2.7', { prompt: 1000, completion: 1000 }, book, 'gateway');
    expect(mc).toBe(260);
  });

  it('prices a platform call past the long-context boundary at the tiered rate', () => {
    const mc = callCostOrUnknown('google/gemini-2.5-pro', { prompt: 300_000, completion: 1000 }, book, 'gateway');
    // 300_000 × $2.50/M + 1_000 × $15/M = $0.765 → 76_500 millicents (flat would be 38_500).
    expect(mc).toBe(76_500);
  });

  it('prices a call at or under the boundary at the flat rate', () => {
    const mc = callCostOrUnknown('google/gemini-2.5-pro', { prompt: 200_000, completion: 1000 }, book, 'gateway');
    // 200_000 × $1.25/M + 1_000 × $10/M = $0.26 → 26_000 millicents.
    expect(mc).toBe(26_000);
  });

  it('values a BYO call at the same tiered rate as the platform call', () => {
    const tokens = { prompt: 300_000, completion: 1000 };
    expect(callCostOrUnknown('google/gemini-2.5-pro', tokens, book, 'byo-direct'))
      .toBe(callCostOrUnknown('google/gemini-2.5-pro', tokens, book, 'gateway'));
  });

  it('keeps an unpriced model unknown, never zero', () => {
    expect(callCostOrUnknown('acme/not-in-book', { prompt: 10, completion: 10 }, book, 'gateway')).toBeUndefined();
  });
});
