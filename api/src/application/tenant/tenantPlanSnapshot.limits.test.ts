import { describe, expect, it } from 'vitest';
import { TenantPlan } from '../../domain/shared/types';
import { LEGACY_PLAN_LIMITS } from '../../domain/tenant/legacyPlanLimits';
import { PLAN_LIMITS } from '../../domain/tenant/planLimitTable';
import { resolveTenantLimits } from '../../domain/tenant/tenantLimits';
import { limitsInputOf, toTenantPlanSnapshot } from './tenantPlanSnapshot';

const NOW = new Date('2026-12-10T00:00:00.000Z');
const row = (limitsEffectiveFrom: string | null) => ({
  id: 1, plan: 'pro', billingStatus: 'active', trialEndsAt: null, tenantUsageOverride: null, limitsEffectiveFrom,
  premiumOverride: false, cardValidatedAt: null, cardValidationStatus: null, memberDefaultSpendCapMillicents: null,
});

describe('plan snapshot carries the grandfathering stamp', () => {
  it('regression: a stamped paid tenant resolves to the legacy limits until the stamp, the current ones after', () => {
    const stamped = limitsInputOf(row('2027-01-10T00:00:00.000Z'), NOW);
    expect(resolveTenantLimits(stamped, NOW)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveTenantLimits(stamped, new Date('2027-01-11T00:00:00.000Z'))).toBe(PLAN_LIMITS[TenantPlan.PRO]);
  });

  it('an unstamped or missing tenant gets the current limits (a new tenant is never grandfathered)', () => {
    expect(resolveTenantLimits(limitsInputOf(row(null), NOW), NOW)).toBe(PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveTenantLimits(limitsInputOf(null, NOW), NOW)).toBe(PLAN_LIMITS[TenantPlan.FREE]);
  });

  it('regression: limitsInputOf keeps a pre-cutover unstamped paid row on the legacy limits, a post-cutover one on the new', () => {
    const unstamped = (createdAt: string) => ({ ...row(null), createdAt, planChangeNotifiedAt: null });
    expect(resolveTenantLimits(limitsInputOf(unstamped('2026-11-01T00:00:00.000Z'), NOW), NOW)).toBe(LEGACY_PLAN_LIMITS[TenantPlan.PRO]);
    expect(resolveTenantLimits(limitsInputOf(unstamped('2027-02-01T00:00:00.000Z'), NOW), NOW)).toBe(PLAN_LIMITS[TenantPlan.PRO]);
  });

  it('the snapshot exposes the stamp for gates that hold the snapshot', () => {
    expect(toTenantPlanSnapshot(row('2027-01-10T00:00:00.000Z'), NOW).limitsEffectiveFrom).toBe('2027-01-10T00:00:00.000Z');
    expect(toTenantPlanSnapshot({ ...row(null), limitsEffectiveFrom: undefined as never }, NOW).limitsEffectiveFrom).toBeNull();
  });
});
