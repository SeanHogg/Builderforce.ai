import { describe, expect, it } from 'vitest';
import { TenantPlan } from '../shared/types';
import { PLAN_LIMITS } from './planLimitTable';
import {
  UNLIMITED,
  hasUnlimitedUsageOverride,
  resolveLimit,
  resolveOverriddenLimit,
  type NumericLimitKey,
} from './limitResolver';
import {
  resolveCloudRunsMonthly,
  resolveConcurrentCloudRuns,
  resolveErrorEventsMonthly,
  resolveFeedbackSubmissionsMonthly,
  resolveImageCreditsDailyLimit,
  resolveIngestionMonthlyBytes,
  resolveOutboundFetchesMonthly,
  resolveStageSandboxRunsMonthly,
  resolveTokenLimits,
} from './PlanLimits';

const PLANS = [TenantPlan.FREE, TenantPlan.PRO, TenantPlan.TEAMS] as const;

describe('hasUnlimitedUsageOverride', () => {
  it('is true only for the -1 sentinel', () => {
    expect(hasUnlimitedUsageOverride({ tenantUsageOverride: -1 })).toBe(true);
    expect(hasUnlimitedUsageOverride({ tenantUsageOverride: null })).toBe(false);
    expect(hasUnlimitedUsageOverride({ tenantUsageOverride: 0 })).toBe(false);
    expect(hasUnlimitedUsageOverride({ tenantUsageOverride: 5_000 })).toBe(false);
  });
});

describe('resolveLimit', () => {
  const KEYS: NumericLimitKey[] = [
    'ingestionMonthlyBytes',
    'errorEventsMonthly',
    'feedbackSubmissionsMonthly',
    'outboundFetchesMonthly',
    'cloudRunsMonthly',
    'stageSandboxRunsMonthly',
    'maxConcurrentCloudRuns',
    'tokenDailyLimit',
    'tokenMonthlyLimit',
  ];

  it('returns the plan value for every key and plan when there is no override', () => {
    for (const plan of PLANS) {
      for (const key of KEYS) {
        expect(resolveLimit(key, { effectivePlan: plan, tenantUsageOverride: null })).toBe(PLAN_LIMITS[plan][key]);
      }
    }
  });

  it('is unlimited for a -1 override on every key', () => {
    for (const key of KEYS) {
      expect(resolveLimit(key, { effectivePlan: TenantPlan.FREE, tenantUsageOverride: -1 })).toBe(UNLIMITED);
    }
  });

  it('is unlimited for a superadmin by default', () => {
    expect(resolveLimit('cloudRunsMonthly', { effectivePlan: TenantPlan.FREE, tenantUsageOverride: null, isSuperadmin: true }))
      .toBe(UNLIMITED);
  });

  it('ignores a superadmin when superadminUnlimited is false, but still honours a -1 override', () => {
    const base = { effectivePlan: TenantPlan.FREE, tenantUsageOverride: null, isSuperadmin: true };
    expect(resolveLimit('maxConcurrentCloudRuns', base, { superadminUnlimited: false }))
      .toBe(PLAN_LIMITS[TenantPlan.FREE].maxConcurrentCloudRuns);
    expect(resolveLimit('maxConcurrentCloudRuns', { ...base, tenantUsageOverride: -1 }, { superadminUnlimited: false }))
      .toBe(UNLIMITED);
  });

  it('a positive override does not lift a non-token meter (different axis)', () => {
    expect(resolveLimit('errorEventsMonthly', { effectivePlan: TenantPlan.FREE, tenantUsageOverride: 999_999_999 }))
      .toBe(PLAN_LIMITS[TenantPlan.FREE].errorEventsMonthly);
  });
});

describe('resolveOverriddenLimit', () => {
  it('-1 is unlimited whatever the fallback', () => {
    expect(resolveOverriddenLimit(-1, 10)).toBe(-1);
  });

  it('an explicit value, zero included, beats the fallback', () => {
    expect(resolveOverriddenLimit(0, 10)).toBe(0);
    expect(resolveOverriddenLimit(250, 10)).toBe(250);
  });

  it('null and undefined take the fallback', () => {
    expect(resolveOverriddenLimit(null, 10)).toBe(10);
    expect(resolveOverriddenLimit(undefined, 10)).toBe(10);
  });

  it('an unlimited fallback is passed through', () => {
    expect(resolveOverriddenLimit(null, -1)).toBe(-1);
  });
});

describe('regression: the named per-meter resolvers still return what each hand-written copy did', () => {
  const free = { effectivePlan: TenantPlan.FREE, tenantUsageOverride: null };
  const unlimited = { effectivePlan: TenantPlan.FREE, tenantUsageOverride: -1 };

  it('each monthly resolver reads its own PlanLimits key', () => {
    const p = PLAN_LIMITS[TenantPlan.FREE];
    expect(resolveIngestionMonthlyBytes(free)).toBe(p.ingestionMonthlyBytes);
    expect(resolveErrorEventsMonthly(free)).toBe(p.errorEventsMonthly);
    expect(resolveFeedbackSubmissionsMonthly(free)).toBe(p.feedbackSubmissionsMonthly);
    expect(resolveOutboundFetchesMonthly(free)).toBe(p.outboundFetchesMonthly);
    expect(resolveCloudRunsMonthly(free)).toBe(p.cloudRunsMonthly);
    expect(resolveStageSandboxRunsMonthly(free)).toBe(p.stageSandboxRunsMonthly);
    expect(resolveConcurrentCloudRuns(free)).toBe(p.maxConcurrentCloudRuns);
  });

  it('each monthly resolver is unlimited for a -1 override or a superadmin', () => {
    for (const resolve of [
      resolveIngestionMonthlyBytes,
      resolveErrorEventsMonthly,
      resolveFeedbackSubmissionsMonthly,
      resolveOutboundFetchesMonthly,
      resolveCloudRunsMonthly,
      resolveStageSandboxRunsMonthly,
    ]) {
      expect(resolve(unlimited)).toBe(-1);
      expect(resolve({ ...free, isSuperadmin: true })).toBe(-1);
    }
  });

  it('the concurrent-run ceiling is lifted by -1 but takes no superadmin input', () => {
    expect(resolveConcurrentCloudRuns(unlimited)).toBe(-1);
  });

  it('the token resolver lifts both caps by credits and still honours -1', () => {
    expect(resolveTokenLimits({ ...free, bonusTokens: 100 })).toEqual({
      dailyLimit: PLAN_LIMITS[TenantPlan.FREE].tokenDailyLimit + 100,
      monthlyLimit: PLAN_LIMITS[TenantPlan.FREE].tokenMonthlyLimit + 100,
    });
    expect(resolveTokenLimits({ ...unlimited, bonusTokens: 100 })).toEqual({ dailyLimit: -1, monthlyLimit: -1 });
  });

  it('the image-credit resolver is the three-state override rule over the plan default', () => {
    expect(resolveImageCreditsDailyLimit(null, TenantPlan.PRO)).toBe(PLAN_LIMITS[TenantPlan.PRO].imageCreditsDailyLimit);
    expect(resolveImageCreditsDailyLimit(-1, TenantPlan.PRO)).toBe(-1);
    expect(resolveImageCreditsDailyLimit(0, TenantPlan.PRO)).toBe(0);
  });
});
