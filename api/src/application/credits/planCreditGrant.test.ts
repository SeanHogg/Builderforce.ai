import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ grantCredits: vi.fn(async (..._args: unknown[]) => true) }));

vi.mock('./creditLedger', () => ({ grantCredits: mocks.grantCredits }));

import { grantPlanCredits, planCreditReference } from './planCreditGrant';
import { TenantPlan } from '../../domain/shared/types';
import { PLAN_LIMITS } from '../../domain/tenant/PlanLimits';

const db = {} as never;
const env = {} as never;
const PERIOD_END = new Date('2027-01-06T00:00:00Z');
const grant = (plan: TenantPlan, seats: number, invoiceId = 'in_1') =>
  grantPlanCredits(db, env, { tenantId: 7, plan, seats, invoiceId, periodEnd: PERIOD_END });

beforeEach(() => mocks.grantCredits.mockClear().mockResolvedValue(true));

describe('grantPlanCredits', () => {
  it('grants the per-seat allowance times seats, referenced by invoice', async () => {
    const result = await grant(TenantPlan.TEAMS, 3);
    const perSeat = PLAN_LIMITS[TenantPlan.TEAMS].aiCreditsMonthlyPerSeat;
    expect(result).toEqual({ granted: true, credits: perSeat * 3 });
    expect(mocks.grantCredits).toHaveBeenCalledWith(db, env, expect.objectContaining({
      tenantId: 7, credits: perSeat * 3, reference: planCreditReference('in_1'),
    }));
    expect(planCreditReference('in_1')).toBe('plan-credits:in_1');
  });

  it('regression: monthly allowance expires at period end and does not roll over', async () => {
    await grant(TenantPlan.PRO, 1);
    const call = mocks.grantCredits.mock.calls[0]![2] as { expiresAt: Date; memo: string };
    expect(call.expiresAt).toEqual(PERIOD_END);
    expect(call.memo).not.toMatch(/\$|\d/);
  });

  it('a replayed invoice reports not granted (the ledger refuses the repeated reference)', async () => {
    mocks.grantCredits.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await grant(TenantPlan.PRO, 1)).granted).toBe(true);
    expect(await grant(TenantPlan.PRO, 1)).toMatchObject({ granted: false, reason: 'already_granted' });
    expect(mocks.grantCredits.mock.calls[1]![2]).toMatchObject({ reference: 'plan-credits:in_1' });
  });

  it('the Free plan has no allowance, so nothing is granted', async () => {
    expect(await grant(TenantPlan.FREE, 1)).toEqual({ granted: false, credits: 0, reason: 'no_allowance' });
    expect(mocks.grantCredits).not.toHaveBeenCalled();
  });

  it('an unlimited plan (-1) grants nothing', async () => {
    vi.resetModules();
    vi.doMock('./creditLedger', () => ({ grantCredits: mocks.grantCredits }));
    vi.doMock('../../domain/tenant/PlanLimits', () => ({ resolveAiCreditsMonthly: () => -1 }));
    const fresh = await import('./planCreditGrant');
    const result = await fresh.grantPlanCredits(db, env, { tenantId: 7, plan: TenantPlan.TEAMS, seats: 2, invoiceId: 'in_u', periodEnd: PERIOD_END });
    expect(result).toEqual({ granted: false, credits: 0, reason: 'unlimited' });
    expect(mocks.grantCredits).not.toHaveBeenCalled();
    vi.doUnmock('../../domain/tenant/PlanLimits');
  });

  it('seats below one count as one', async () => {
    const result = await grant(TenantPlan.PRO, 0);
    expect(result).toMatchObject({ granted: true, credits: PLAN_LIMITS[TenantPlan.PRO].aiCreditsMonthlyPerSeat });
  });
});
