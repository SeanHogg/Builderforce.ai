import { describe, expect, it } from 'vitest';
import { snapshotPriceBook } from './snapshotPriceBook.js';
import {
  PLANNING_INPUT_SHARE,
  PLANNING_REFERENCE_MODELS,
  blendedPerMillion,
  planningPerMillion,
} from './planningPrice.js';
import { priceBookFromPrices } from './priceBook.js';

describe('planning prices', () => {
  it('prices every class from a model the catalog snapshot carries', () => {
    for (const model of Object.values(PLANNING_REFERENCE_MODELS)) {
      expect(snapshotPriceBook().priceOf(model), model).toBeDefined();
    }
  });

  it('blends the prompt and completion rates by the input share', () => {
    const book = priceBookFromPrices([['acme/m', { input: 0.000004, output: 0.00002 }]]);
    expect(blendedPerMillion('acme/m', book)).toBeCloseTo(4 * PLANNING_INPUT_SHARE + 20 * (1 - PLANNING_INPUT_SHARE), 9);
  });

  it('is 0 for a model the book does not price, never NaN', () => {
    expect(blendedPerMillion('acme/unknown', priceBookFromPrices([]))).toBe(0);
  });

  it('orders the classes frontier > mid > budget', () => {
    expect(planningPerMillion('frontier')).toBeGreaterThan(planningPerMillion('mid'));
    expect(planningPerMillion('mid')).toBeGreaterThan(planningPerMillion('budget'));
    expect(planningPerMillion('budget')).toBeGreaterThan(0);
  });
});
