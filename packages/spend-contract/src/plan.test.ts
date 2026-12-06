import { describe, expect, it } from 'vitest';
import { PLAN_TIERS, isPaidPlan, isPlanTier } from './plan.js';

describe('PLAN_TIERS', () => {
  it('names the three tiers, free first', () => {
    expect([...PLAN_TIERS]).toEqual(['free', 'pro', 'teams']);
  });
});

describe('isPlanTier', () => {
  it('accepts every tier and rejects anything else', () => {
    for (const tier of PLAN_TIERS) expect(isPlanTier(tier)).toBe(true);
    expect(isPlanTier('enterprise')).toBe(false);
    expect(isPlanTier(null)).toBe(false);
    expect(isPlanTier(1)).toBe(false);
  });
});

describe('isPaidPlan', () => {
  it('is false only for free', () => {
    expect(isPaidPlan('free')).toBe(false);
    expect(isPaidPlan('pro')).toBe(true);
    expect(isPaidPlan('teams')).toBe(true);
  });

  it('is false for a missing plan', () => {
    expect(isPaidPlan(null)).toBe(false);
    expect(isPaidPlan(undefined)).toBe(false);
  });
});
