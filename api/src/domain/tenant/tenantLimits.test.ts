import { describe, expect, it } from 'vitest';
import { TenantPlan } from '../shared/types';
import { LEGACY_PLAN_LIMITS } from './legacyPlanLimits';
import { PLAN_LIMITS } from './planLimitTable';
import { effectiveLimitsFrom, isOnLegacyLimits, PLAN_LIMITS_CUTOVER_AT, resolveSubjectLimits, resolveTenantLimits } from './tenantLimits';
import { resolveAiCreditsMonthly } from './PlanLimits';

const NOW = new Date('2026-12-10T00:00:00.000Z');
const FUTURE = '2027-01-10T00:00:00.000Z';
const PAST = '2026-12-01T00:00:00.000Z';

describe('resolveTenantLimits', () => {
  it('a paid subscriber stamped with a future date keeps the legacy limits', () => {
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.PRO, limitsEffectiveFrom: FUTURE }, NOW)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.TEAMS, limitsEffectiveFrom: new Date(FUTURE) }, NOW)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.TEAMS]);
  });

  it('switches to the current table at and after the effective date', () => {
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.PRO, limitsEffectiveFrom: PAST }, NOW)).toBe(PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.PRO, limitsEffectiveFrom: NOW }, NOW)).toBe(PLAN_LIMITS[TenantPlan.PRO]);
  });

  it('a new or unstamped tenant gets the current limits immediately', () => {
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.PRO }, NOW)).toBe(PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.TEAMS, limitsEffectiveFrom: null }, NOW)).toBe(PLAN_LIMITS[TenantPlan.TEAMS]);
  });

  it('free has nothing to grandfather, whatever the stamp says', () => {
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.FREE, limitsEffectiveFrom: FUTURE }, NOW)).toBe(PLAN_LIMITS[TenantPlan.FREE]);
    expect(isOnLegacyLimits({ effectivePlan: TenantPlan.FREE, limitsEffectiveFrom: FUTURE }, NOW)).toBe(false);
  });

  it('ignores an unparseable stamp rather than freezing the tenant on legacy limits', () => {
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.PRO, limitsEffectiveFrom: 'not-a-date' }, NOW)).toBe(PLAN_LIMITS[TenantPlan.PRO]);
  });

  it('accepts the gateway plan string and a bare plan', () => {
    expect(resolveTenantLimits({ effectivePlan: 'pro', limitsEffectiveFrom: FUTURE }, NOW)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveSubjectLimits('teams', NOW)).toBe(PLAN_LIMITS[TenantPlan.TEAMS]);
  });

  it('regression: the per-meter resolvers read the grandfathered table through the same stamp', () => {
    const input = { effectivePlan: TenantPlan.PRO, limitsEffectiveFrom: FUTURE, tenantUsageOverride: null, seats: 2 };
    expect(resolveAiCreditsMonthly(input)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.PRO].aiCreditsMonthlyPerSeat * 2);
  });
});

describe('regression: existing subscribers keep legacy limits until noticed (spec 7.1)', () => {
  const BEFORE_CUTOVER = '2026-11-01T00:00:00.000Z';
  const AFTER_CUTOVER = new Date(PLAN_LIMITS_CUTOVER_AT.getTime() + 86_400_000).toISOString();
  const AFTER_NOW = new Date(PLAN_LIMITS_CUTOVER_AT.getTime() + 2 * 86_400_000);

  it('regression: the cutover is the deploy date, 2026-12-06T00:00:00Z', () => {
    expect(PLAN_LIMITS_CUTOVER_AT.toISOString()).toBe('2026-12-06T00:00:00.000Z');
  });

  it('an unstamped, unnoticed paid tenant created before the cutover gets the legacy limits', () => {
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.PRO, createdAt: BEFORE_CUTOVER }, NOW)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.TEAMS, createdAt: new Date(BEFORE_CUTOVER), limitsEffectiveFrom: null, planChangeNotifiedAt: null }, AFTER_NOW)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.TEAMS]);
  });

  it('a new paid tenant created after the cutover gets the new limits', () => {
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.PRO, createdAt: AFTER_CUTOVER }, AFTER_NOW)).toBe(PLAN_LIMITS[TenantPlan.PRO]);
  });

  it('a stamped tenant gets legacy before its effective date and the new limits after it', () => {
    const stamped = { effectivePlan: TenantPlan.PRO, createdAt: BEFORE_CUTOVER, limitsEffectiveFrom: FUTURE, planChangeNotifiedAt: PAST };
    expect(resolveTenantLimits(stamped, NOW)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveTenantLimits(stamped, new Date('2027-01-11T00:00:00.000Z'))).toBe(PLAN_LIMITS[TenantPlan.PRO]);
  });

  it('free stays on the free table, and effectiveLimitsFrom reports the stamp or null', () => {
    expect(resolveTenantLimits({ effectivePlan: TenantPlan.FREE, createdAt: BEFORE_CUTOVER }, NOW)).toBe(PLAN_LIMITS[TenantPlan.FREE]);
    expect(effectiveLimitsFrom({ limitsEffectiveFrom: FUTURE, createdAt: BEFORE_CUTOVER })).toBe(FUTURE);
    expect(effectiveLimitsFrom({ createdAt: AFTER_CUTOVER })).toBeNull();
    expect(effectiveLimitsFrom(null)).toBeNull();
  });
});

describe('LEGACY_PLAN_LIMITS', () => {
  it('is frozen so a later table edit can never move a grandfathered subscriber', () => {
    expect(Object.isFrozen(LEGACY_PLAN_LIMITS)).toBe(true);
    expect(Object.isFrozen(LEGACY_PLAN_LIMITS[TenantPlan.PRO])).toBe(true);
    expect(Object.isFrozen(LEGACY_PLAN_LIMITS[TenantPlan.TEAMS])).toBe(true);
  });

  it('carries every PlanLimits key for each paid plan', () => {
    for (const plan of [TenantPlan.PRO, TenantPlan.TEAMS] as const) {
      expect(Object.keys(LEGACY_PLAN_LIMITS[plan]).sort()).toEqual(Object.keys(PLAN_LIMITS[plan]).sort());
    }
  });
});
