import { describe, expect, it } from 'vitest';
import { TenantPlan } from '../shared/types';
import { PLAN_LIMITS } from './planLimitTable';
import {
  UNLIMITED,
  hasUnlimitedUsageOverride,
  resolveLimit,
  type NumericLimitKey,
} from './limitResolver';
import {
  resolveCloudRunsMonthly,
  resolveConcurrentCloudRuns,
  resolveErrorEventsMonthly,
  resolveFeedbackSubmissionsMonthly,
  resolveIngestionMonthlyBytes,
  resolveOutboundFetchesMonthly,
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
    'maxConcurrentCloudRuns',
    'tokenDailyLimit',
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
    expect(resolveConcurrentCloudRuns(free)).toBe(p.maxConcurrentCloudRuns);
  });

  it('each monthly resolver is unlimited for a -1 override or a superadmin', () => {
    for (const resolve of [
      resolveIngestionMonthlyBytes,
      resolveErrorEventsMonthly,
      resolveFeedbackSubmissionsMonthly,
      resolveOutboundFetchesMonthly,
      resolveCloudRunsMonthly,
    ]) {
      expect(resolve(unlimited)).toBe(-1);
      expect(resolve({ ...free, isSuperadmin: true })).toBe(-1);
    }
  });

  it('the concurrent-run ceiling is lifted by -1 but takes no superadmin input', () => {
    expect(resolveConcurrentCloudRuns(unlimited)).toBe(-1);
  });

  it('regression: the token resolver resolves only the daily burst limit and honours -1', () => {
    expect(resolveTokenLimits(free)).toEqual({ dailyLimit: PLAN_LIMITS[TenantPlan.FREE].tokenDailyLimit });
    expect(resolveTokenLimits(unlimited)).toEqual({ dailyLimit: -1 });
  });
});
