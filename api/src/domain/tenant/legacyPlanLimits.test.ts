import { describe, expect, it } from 'vitest';
import { TenantPlan } from '../shared/types';
import { LEGACY_PLAN_LIMITS } from './legacyPlanLimits';

const GiB = 1024 ** 3;

describe('LEGACY_PLAN_LIMITS byte allowances', () => {
  // regression: one byte format everywhere (2026-12-16). Binary bytes, so grandfathered allowances only grew.
  it('regression: PRO and TEAMS byte allowances are binary', () => {
    expect(LEGACY_PLAN_LIMITS[TenantPlan.PRO].dataStorageBytesPerSeat).toBe(GiB);
    expect(LEGACY_PLAN_LIMITS[TenantPlan.PRO].ingestionMonthlyBytes).toBe(5 * GiB);
    expect(LEGACY_PLAN_LIMITS[TenantPlan.TEAMS].dataStorageBytesPerSeat).toBe(GiB);
    expect(LEGACY_PLAN_LIMITS[TenantPlan.TEAMS].ingestionMonthlyBytes).toBe(-1);
  });

  it('regression: no grandfathered allowance is below its old decimal value', () => {
    expect(LEGACY_PLAN_LIMITS[TenantPlan.PRO].dataStorageBytesPerSeat).toBeGreaterThan(1_000_000_000);
    expect(LEGACY_PLAN_LIMITS[TenantPlan.PRO].ingestionMonthlyBytes).toBeGreaterThan(5_000_000_000);
    expect(LEGACY_PLAN_LIMITS[TenantPlan.TEAMS].dataStorageBytesPerSeat).toBeGreaterThan(1_000_000_000);
  });
});
