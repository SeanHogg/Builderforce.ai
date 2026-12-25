import { describe, expect, it } from 'vitest';
import { AD_TARGETING_DIMENSIONS, isUntargeted, targetingDimensionsUsed } from './adTargetingDimensions';

describe('targetingDimensionsUsed', () => {
  it('names every constrained dimension, in the vocabulary order', () => {
    expect(targetingDimensionsUsed({
      countries: ['US'], ageMin: 18, genders: ['female'], interests: ['golf'], placements: ['feed'], devices: ['mobile'],
    })).toEqual([...AD_TARGETING_DIMENSIONS]);
  });

  it('an absent key or an empty list is not a constraint', () => {
    expect(targetingDimensionsUsed({ countries: [], genders: [], interests: [], placements: [], devices: [] })).toEqual([]);
    expect(targetingDimensionsUsed({})).toEqual([]);
  });

  it('either age bound alone constrains age; a null bound does not', () => {
    expect(targetingDimensionsUsed({ ageMax: 40 })).toEqual(['age']);
    expect(targetingDimensionsUsed({ ageMin: null, ageMax: null })).toEqual([]);
    expect(targetingDimensionsUsed({ ageMin: 0 })).toEqual(['age']);
  });
});

describe('isUntargeted', () => {
  it('is true only when nothing is constrained', () => {
    expect(isUntargeted({})).toBe(true);
    expect(isUntargeted({ devices: [] })).toBe(true);
    expect(isUntargeted({ countries: ['DE'] })).toBe(false);
  });
});
