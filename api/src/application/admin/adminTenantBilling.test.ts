import { describe, expect, it } from 'vitest';
import { highestWorkspacePlan, tenantBillingState } from './adminTenantBilling';

const NOW = new Date('2026-12-07T12:00:00Z');
const FUTURE = '2026-12-20T12:00:00.000Z';
const PAST = '2026-11-20T12:00:00.000Z';
const NEW_TENANT = '2026-12-07T00:00:00.000Z';

describe('tenantBillingState — the directory reads plans through the domain rules', () => {
  it('regression: an active Teams workspace is paid and on Teams (the old SQL CASE read it as free)', () => {
    expect(tenantBillingState({ plan: 'teams', billingStatus: 'active', createdAt: NEW_TENANT }, NOW)).toMatchObject({
      effectivePlan: 'teams', isPaid: true, isTrialing: false,
    });
  });

  it('regression: a trialing workspace is reported trialing, on its trial plan, and not paid', () => {
    expect(tenantBillingState({ plan: 'pro', billingStatus: 'trialing', trialEndsAt: FUTURE, createdAt: NEW_TENANT }, NOW)).toEqual({
      effectivePlan: 'pro', isPaid: false, isTrialing: true, trialEndsAt: FUTURE, legacyLimits: false,
    });
  });

  it('an expired trial is free and no longer trialing', () => {
    expect(tenantBillingState({ plan: 'pro', billingStatus: 'trialing', trialEndsAt: PAST }, NOW)).toMatchObject({
      effectivePlan: 'free', isPaid: false, isTrialing: false,
    });
  });

  it('a demo workspace on an active plan is served the plan but is not paid', () => {
    expect(tenantBillingState({ plan: 'pro', billingStatus: 'active', isDemo: true }, NOW)).toMatchObject({
      effectivePlan: 'pro', isPaid: false,
    });
  });

  it('flags a paid workspace still on the legacy limits (future stamp), and not once the stamp passes', () => {
    expect(tenantBillingState({ plan: 'pro', billingStatus: 'active', limitsEffectiveFrom: FUTURE }, NOW).legacyLimits).toBe(true);
    expect(tenantBillingState({ plan: 'pro', billingStatus: 'active', limitsEffectiveFrom: PAST }, NOW).legacyLimits).toBe(false);
    expect(tenantBillingState({ plan: 'free', billingStatus: 'none', limitsEffectiveFrom: FUTURE }, NOW).legacyLimits).toBe(false);
  });
});

describe('highestWorkspacePlan', () => {
  it('is free with no workspaces', () => {
    expect(highestWorkspacePlan([], NOW)).toEqual({ highestPlan: 'free', hasPaidWorkspace: false });
  });

  it('takes the highest effective plan and whether any workspace is paid', () => {
    expect(highestWorkspacePlan([
      { plan: 'pro', billingStatus: 'trialing', trialEndsAt: FUTURE },
      { plan: 'teams', billingStatus: 'cancelled' },
    ], NOW)).toEqual({ highestPlan: 'pro', hasPaidWorkspace: false });
    expect(highestWorkspacePlan([
      { plan: 'free', billingStatus: 'none' },
      { plan: 'teams', billingStatus: 'active' },
    ], NOW)).toEqual({ highestPlan: 'teams', hasPaidWorkspace: true });
  });
});
