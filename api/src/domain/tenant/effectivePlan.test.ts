import { describe, expect, it } from 'vitest';
import { TenantBillingStatus, TenantPlan } from '../shared/types';
import { isActivePayingTenant, parsePlan } from './effectivePlan';

describe('parsePlan', () => {
  it('maps each plan string to its enum value', () => {
    expect(parsePlan('free')).toBe(TenantPlan.FREE);
    expect(parsePlan('pro')).toBe(TenantPlan.PRO);
    expect(parsePlan('teams')).toBe(TenantPlan.TEAMS);
  });

  it('is idempotent over the enum itself', () => {
    expect(parsePlan(TenantPlan.TEAMS)).toBe(TenantPlan.TEAMS);
  });

  it('reads anything unknown or missing as free, never as paid', () => {
    expect(parsePlan('enterprise')).toBe(TenantPlan.FREE);
    expect(parsePlan('')).toBe(TenantPlan.FREE);
    expect(parsePlan(null)).toBe(TenantPlan.FREE);
    expect(parsePlan(undefined)).toBe(TenantPlan.FREE);
  });
});

describe('isActivePayingTenant', () => {
  it('is true for an active subscription on a paid plan', () => {
    expect(isActivePayingTenant({ billingStatus: TenantBillingStatus.ACTIVE, plan: TenantPlan.PRO })).toBe(true);
    expect(isActivePayingTenant({ billingStatus: 'active', plan: 'teams' })).toBe(true);
  });

  it('is false on the free plan even when billing is active', () => {
    expect(isActivePayingTenant({ billingStatus: TenantBillingStatus.ACTIVE, plan: TenantPlan.FREE })).toBe(false);
  });

  it('is false for a trial, a lapsed or a missing subscription', () => {
    for (const billingStatus of ['trialing', 'past_due', 'cancelled', 'pending', 'none', null, undefined]) {
      expect(isActivePayingTenant({ billingStatus, plan: TenantPlan.PRO })).toBe(false);
    }
  });

  it('regression: a missing plan on an active subscription is not treated as free', () => {
    expect(isActivePayingTenant({ billingStatus: 'active' })).toBe(true);
  });
});
