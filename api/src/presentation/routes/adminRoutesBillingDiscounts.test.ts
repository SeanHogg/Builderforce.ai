import { describe, expect, it } from 'vitest';
import { discountCodeError, discountDurationError, discountPercentError } from './adminRoutesBillingDiscounts';

describe('discount code field rules', () => {
  it('accepts a 3-64 char code of letters, digits, _ and -', () => {
    expect(discountCodeError('SAVE-20_X')).toBeNull();
    expect(discountCodeError('AB')).toBe('Code must be 3–64 letters, numbers, _ or -');
    expect(discountCodeError('bad code')).not.toBeNull();
  });

  it('percentOff is an integer 1..100', () => {
    expect(discountPercentError(1)).toBeNull();
    expect(discountPercentError(100)).toBeNull();
    for (const bad of [0, 101, 1.5, NaN]) {
      expect(discountPercentError(bad)).toBe('percentOff must be an integer from 1 to 100');
    }
  });

  it('durationYears is an integer 1..20', () => {
    expect(discountDurationError(20)).toBeNull();
    for (const bad of [0, 21, 2.5, NaN]) {
      expect(discountDurationError(bad)).toBe('durationYears must be an integer from 1 to 20');
    }
  });
});
