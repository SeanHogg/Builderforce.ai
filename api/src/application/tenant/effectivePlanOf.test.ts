import { describe, expect, it } from 'vitest';
import { TenantPlan } from '../../domain/shared/types';
import { effectivePlanOf } from './tenantPlanSnapshot';

const NOW = new Date('2026-12-06T12:00:00Z');
const FUTURE = new Date('2026-12-20T12:00:00Z');
const PAST = new Date('2026-11-20T12:00:00Z');

describe('effectivePlanOf', () => {
  it('a missing tenant is free', () => {
    expect(effectivePlanOf(null, NOW)).toBe(TenantPlan.FREE);
  });

  it('an active subscription gets its purchased plan', () => {
    expect(effectivePlanOf({ plan: 'teams', billingStatus: 'active', trialEndsAt: null }, NOW)).toBe(TenantPlan.TEAMS);
    expect(effectivePlanOf({ plan: 'pro', billingStatus: 'active', trialEndsAt: null }, NOW)).toBe(TenantPlan.PRO);
  });

  it('an unexpired trial gets the trial plan, whether the end is a Date or a cached ISO string', () => {
    expect(effectivePlanOf({ plan: 'pro', billingStatus: 'trialing', trialEndsAt: FUTURE }, NOW)).toBe(TenantPlan.PRO);
    expect(effectivePlanOf({ plan: 'pro', billingStatus: 'trialing', trialEndsAt: FUTURE.toISOString() }, NOW)).toBe(TenantPlan.PRO);
  });

  it('an expired trial and every lapsed status is free', () => {
    expect(effectivePlanOf({ plan: 'pro', billingStatus: 'trialing', trialEndsAt: PAST }, NOW)).toBe(TenantPlan.FREE);
    for (const billingStatus of ['past_due', 'cancelled', 'pending', 'none']) {
      expect(effectivePlanOf({ plan: 'pro', billingStatus, trialEndsAt: null }, NOW)).toBe(TenantPlan.FREE);
    }
  });

  it('regression: a raw row with a null plan or billing status reads as free, the old inline defaults', () => {
    expect(effectivePlanOf({ plan: null, billingStatus: null, trialEndsAt: null }, NOW)).toBe(TenantPlan.FREE);
    expect(effectivePlanOf({ billingStatus: 'active' }, NOW)).toBe(TenantPlan.FREE);
  });

  it('regression: an unknown stored plan string is free, not paid', () => {
    expect(effectivePlanOf({ plan: 'enterprise', billingStatus: 'active', trialEndsAt: null }, NOW)).toBe(TenantPlan.FREE);
  });
});
