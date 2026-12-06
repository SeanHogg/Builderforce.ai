import { describe, expect, it } from 'vitest';
import {
  getLimits,
  resolveTokenLimits,
  resolveIngestionMonthlyBytes,
  PLAN_LIMITS,
  GUEST_CHAT_LIMITS,
} from './PlanLimits';
import { TenantPlan } from '../shared/types';

describe('PlanLimits — anonymous guest requests', () => {
  it('allows ten requests per visitor while retaining shared-IP headroom', () => {
    expect(GUEST_CHAT_LIMITS.messagesDailyLimit).toBe(10);
    expect(GUEST_CHAT_LIMITS.ipMessagesDailyLimit).toBe(50);
  });
});

describe('PlanLimits — creation-session limits', () => {
  it('every plan declares the creation-session limits as numbers', () => {
    for (const plan of [TenantPlan.FREE, TenantPlan.PRO, TenantPlan.TEAMS]) {
      const l = getLimits(plan);
      expect(typeof l.maxCreationSessions).toBe('number');
      expect(typeof l.maxCreationSessionCollaborators).toBe('number');
      expect(typeof l.maxCreationSessionTemplates).toBe('number');
      expect(typeof l.maxCreationSessionHistory).toBe('number');
      expect(typeof l.maxCreationDatasetRows).toBe('number');
      expect(typeof l.maxCreationRealtimeEditors).toBe('number');
      expect(typeof l.maxCreationArtifactBytes).toBe('number');
    }
  });
});

describe('resolveTokenLimits — one resolver shared by the gate and the meter', () => {
  it('free, no override → the plan daily burst default', () => {
    expect(resolveTokenLimits({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: null }))
      .toEqual({ dailyLimit: 10_000 });
  });

  it('regression: the monthly token cap is gone — only the daily burst limit is resolved', () => {
    expect(resolveTokenLimits({ effectivePlan: TenantPlan.TEAMS, tenantUsageOverride: null })).not.toHaveProperty('monthlyLimit');
  });

  it('override -1 → unlimited', () => {
    expect(resolveTokenLimits({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: -1 }))
      .toEqual({ dailyLimit: -1 });
  });

  it('superadmin → unlimited regardless of plan', () => {
    expect(resolveTokenLimits({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: null, isSuperadmin: true }))
      .toEqual({ dailyLimit: -1 });
  });

  it('explicit positive daily override → that daily value', () => {
    expect(resolveTokenLimits({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: 200_000 }))
      .toEqual({ dailyLimit: 200_000 });
  });
});

describe('PlanLimits — monthly data-ingestion allowance (consumption meter)', () => {
  it('every plan declares ingestionMonthlyBytes', () => {
    for (const plan of [TenantPlan.FREE, TenantPlan.PRO, TenantPlan.TEAMS]) {
      expect(typeof getLimits(plan).ingestionMonthlyBytes).toBe('number');
    }
  });

  it('free is capped, pro is higher, teams is unlimited (-1)', () => {
    expect(PLAN_LIMITS[TenantPlan.FREE].ingestionMonthlyBytes).toBeGreaterThan(0);
    expect(PLAN_LIMITS[TenantPlan.PRO].ingestionMonthlyBytes)
      .toBeGreaterThan(PLAN_LIMITS[TenantPlan.FREE].ingestionMonthlyBytes);
    expect(PLAN_LIMITS[TenantPlan.TEAMS].ingestionMonthlyBytes).toBe(-1);
  });
});

describe('resolveIngestionMonthlyBytes', () => {
  it('free, no override → plan default', () => {
    expect(resolveIngestionMonthlyBytes({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: null }))
      .toBe(PLAN_LIMITS[TenantPlan.FREE].ingestionMonthlyBytes);
  });

  it('teams → unlimited (-1)', () => {
    expect(resolveIngestionMonthlyBytes({ effectivePlan: TenantPlan.TEAMS, tenantUsageOverride: null })).toBe(-1);
  });

  it('override -1 / superadmin → unlimited across meters', () => {
    expect(resolveIngestionMonthlyBytes({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: -1 })).toBe(-1);
    expect(resolveIngestionMonthlyBytes({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: null, isSuperadmin: true })).toBe(-1);
  });

  it('a positive TOKEN override does NOT lift the ingestion cap (different axis)', () => {
    expect(resolveIngestionMonthlyBytes({ effectivePlan: TenantPlan.FREE, tenantUsageOverride: 200_000 }))
      .toBe(PLAN_LIMITS[TenantPlan.FREE].ingestionMonthlyBytes);
  });
});

describe('regression: media and sandbox are priced in credits and minutes, not their own per-plan counts', () => {
  it('no plan row carries the retired token-monthly, image, video or sandbox-run allowances', () => {
    for (const plan of [TenantPlan.FREE, TenantPlan.PRO, TenantPlan.TEAMS]) {
      const keys = Object.keys(getLimits(plan));
      for (const retired of ['tokenMonthlyLimit', 'imageCreditsDailyLimit', 'videoSecondsDailyLimit', 'stageSandboxRunsMonthly']) {
        expect(keys).not.toContain(retired);
      }
      // The daily token limit stays: it is the burst guard.
      expect(typeof getLimits(plan).tokenDailyLimit).toBe('number');
    }
  });
});
