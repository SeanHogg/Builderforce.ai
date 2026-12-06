import { describe, expect, it } from 'vitest';
import { costSourceOf } from './usageCostSource';

describe('costSourceOf', () => {
  it('is null for a BYO row (no platform token cost)', () => {
    expect(costSourceOf({ model: 'acme/paid', byo: true }, false)).toBeNull();
  });
  it('is estimated when a price resolved', () => {
    expect(costSourceOf({ model: 'acme/paid' }, true)).toBe('estimated');
  });
  it('is unpriced when a paid platform model has no price', () => {
    expect(costSourceOf({ model: 'acme/paid' }, false)).toBe('unpriced');
  });
  it('is estimated for a free model with no price', () => {
    expect(costSourceOf({ model: 'acme/model:free' }, false)).toBe('estimated');
  });
});
