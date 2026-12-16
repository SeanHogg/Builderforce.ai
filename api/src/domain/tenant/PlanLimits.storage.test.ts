import { describe, expect, it } from 'vitest';
import {
  PLAN_LIMITS,
  resolveAiCreditsMonthly,
  resolveContainerMinutesMonthly,
  resolveDataStorageBytes,
  resolveHistoryRetentionDays,
} from './PlanLimits';
import { LEGACY_PLAN_LIMITS } from './legacyPlanLimits';
import { resolvePerSeatLimit } from './limitResolver';
import { TenantPlan } from '../shared/types';

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

const input = (effectivePlan: TenantPlan, seats: number, extra: Partial<{ tenantUsageOverride: number | null; isSuperadmin: boolean }> = {}) => ({
  effectivePlan,
  tenantUsageOverride: null,
  seats,
  ...extra,
});

describe('PlanLimits: Auto request windows', () => {
  it('regression: Auto windows are 75 / 600 / 1500 per 5 hours and legacy Pro/Teams match', () => {
    expect(PLAN_LIMITS[TenantPlan.FREE].autoRequestsPer5Hours).toBe(75);
    expect(PLAN_LIMITS[TenantPlan.PRO].autoRequestsPer5Hours).toBe(600);
    expect(PLAN_LIMITS[TenantPlan.TEAMS].autoRequestsPer5Hours).toBe(1500);
    expect(LEGACY_PLAN_LIMITS[TenantPlan.PRO].autoRequestsPer5Hours).toBe(600);
    expect(LEGACY_PLAN_LIMITS[TenantPlan.TEAMS].autoRequestsPer5Hours).toBe(1500);
  });
});

describe('PlanLimits: storage, retention, container and credit fields', () => {
  it('declares the four zero-cost-platform fields on every plan', () => {
    // regression: one byte format everywhere (2026-12-16) — allowances are binary sizes.
    expect(PLAN_LIMITS[TenantPlan.FREE].dataStorageBytesPerSeat).toBe(50 * MiB);
    expect(PLAN_LIMITS[TenantPlan.PRO].dataStorageBytesPerSeat).toBe(GiB);
    expect(PLAN_LIMITS[TenantPlan.TEAMS].dataStorageBytesPerSeat).toBe(GiB);
    expect(PLAN_LIMITS[TenantPlan.FREE].historyRetentionDays).toBe(90);
    expect(PLAN_LIMITS[TenantPlan.PRO].historyRetentionDays).toBe(365);
    expect(PLAN_LIMITS[TenantPlan.TEAMS].historyRetentionDays).toBe(730);
    expect(PLAN_LIMITS[TenantPlan.FREE].containerMinutesMonthlyPerSeat).toBe(0);
    expect(PLAN_LIMITS[TenantPlan.PRO].containerMinutesMonthlyPerSeat).toBe(500);
    expect(PLAN_LIMITS[TenantPlan.TEAMS].containerMinutesMonthlyPerSeat).toBe(300);
    expect(PLAN_LIMITS[TenantPlan.FREE].aiCreditsMonthlyPerSeat).toBe(0);
    expect(PLAN_LIMITS[TenantPlan.PRO].aiCreditsMonthlyPerSeat).toBe(500);
    expect(PLAN_LIMITS[TenantPlan.TEAMS].aiCreditsMonthlyPerSeat).toBe(450);
  });

  it('multiplies the per-seat storage allowance by the seats', () => {
    // regression: one byte format everywhere (2026-12-16)
    expect(resolveDataStorageBytes(input(TenantPlan.TEAMS, 5))).toBe(5 * GiB);
    // regression: one byte format everywhere (2026-12-16)
    expect(resolveDataStorageBytes(input(TenantPlan.FREE, 1))).toBe(50 * MiB);
    expect(resolveContainerMinutesMonthly(input(TenantPlan.TEAMS, 4))).toBe(1_200);
    expect(resolveAiCreditsMonthly(input(TenantPlan.TEAMS, 3))).toBe(1_350);
  });

  it('treats zero or fractional seats as at least one seat', () => {
    // regression: one byte format everywhere (2026-12-16)
    expect(resolveDataStorageBytes(input(TenantPlan.PRO, 0))).toBe(GiB);
    // regression: one byte format everywhere (2026-12-16)
    expect(resolveDataStorageBytes(input(TenantPlan.PRO, 2.9))).toBe(2 * GiB);
  });

  it('is unlimited under a -1 usage override or a superadmin', () => {
    expect(resolveDataStorageBytes(input(TenantPlan.FREE, 3, { tenantUsageOverride: -1 }))).toBe(-1);
    expect(resolveDataStorageBytes(input(TenantPlan.FREE, 3, { isSuperadmin: true }))).toBe(-1);
    expect(resolvePerSeatLimit('dataStorageBytesPerSeat', input(TenantPlan.FREE, 3, { isSuperadmin: true }), { superadminUnlimited: false })).toBe(150 * MiB); // regression: one byte format everywhere (2026-12-16)
  });

  it('reads the retention window from the plan', () => {
    expect(resolveHistoryRetentionDays(TenantPlan.FREE)).toBe(90);
    expect(resolveHistoryRetentionDays(TenantPlan.TEAMS)).toBe(730);
  });
});
