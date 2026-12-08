import { describe, expect, it } from 'vitest';
import { priceForCycle } from './billingCycle.js';

describe('priceForCycle', () => {
  it('picks the yearly figure for the yearly cycle', () => {
    expect(priceForCycle('yearly', 10, 100)).toBe(100);
  });
  it('picks the monthly figure for monthly and any unknown cycle', () => {
    expect(priceForCycle('monthly', 10, 100)).toBe(10);
    expect(priceForCycle('quarterly', 10, 100)).toBe(10);
  });
});
