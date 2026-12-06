/**
 * The cost forecast budgets against the daily cap the gateway ENFORCES (override,
 * credits and superadmin applied via resolveTenantTokenLimits) — not the bare plan
 * default — and an unlimited cap never reads as "over budget".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 8); c.set('userId', 'u-1'); await next(); },
}));

const limits = vi.hoisted(() => ({ resolveTenantTokenLimits: vi.fn() }));
vi.mock('../../application/llm/tenantTokenAvailability', () => limits);
vi.mock('../../application/tenant/tenantPlanSnapshot', () => ({
  loadTenantPlanRow: vi.fn(async () => ({ plan: 'pro', billingStatus: 'active' })),
  effectivePlanOf: vi.fn(() => 'pro'),
}));
vi.mock('../../application/llm/tokenUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/tokenUsage')>()),
  sumTenantTextTokens: vi.fn(async () => 1_000),
}));

import { budgetAdvice, createCostForecastRoutes } from './costForecastRoutes';

const post = () => createCostForecastRoutes({} as any).request('/', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ context: ['fix the login bug'] }),
});

beforeEach(() => limits.resolveTenantTokenLimits.mockReset());

describe('POST /api/cost-forecast budget', () => {
  it('uses the enforced (override) daily limit, not the plan default', async () => {
    limits.resolveTenantTokenLimits.mockResolvedValue({ dailyLimit: 2_500, effectivePlan: 'pro' });
    const body = await (await post()).json() as any;
    expect(body.budget).toMatchObject({ dailyLimit: 2_500, unlimited: false, tokensUsedToday: 1_000, remainingBudget: 1_500 });
    expect(limits.resolveTenantTokenLimits).toHaveBeenCalledWith({}, 8, { actingUserId: 'u-1' }, undefined);
  });

  it('an unlimited cap always fits and reports remaining as -1', async () => {
    limits.resolveTenantTokenLimits.mockResolvedValue({ dailyLimit: -1, effectivePlan: 'pro' });
    const body = await (await post()).json() as any;
    expect(body.budget).toMatchObject({ dailyLimit: -1, unlimited: true, remainingBudget: -1, fitsInBudget: true });
    expect(body.advice).toBeNull();
  });

  it('regression: advice is structured data (a code and numbers), never prose or an upgrade pitch', async () => {
    limits.resolveTenantTokenLimits.mockResolvedValue({ dailyLimit: 1_005, effectivePlan: 'pro' }); // 5 tokens left
    const body = await (await post()).json() as any;
    expect(body.advice).toMatchObject({ code: 'exceeds_budget', remainingTokens: 5 });
    expect(typeof body.advice.totalTokens).toBe('number');
    expect(JSON.stringify(body.advice)).not.toMatch(/Upgrade|tokens\/day|rejected/);
  });
});

describe('budgetAdvice', () => {
  it('is null when it fits comfortably or the cap is unlimited', () => {
    expect(budgetAdvice({ fitsInBudget: true, unlimited: true, totalTokens: 10, remainingBudget: -1 })).toBeNull();
    expect(budgetAdvice({ fitsInBudget: true, unlimited: false, totalTokens: 10, remainingBudget: 1_000 })).toBeNull();
  });

  it('names a request that will be refused, and one that uses most of what is left', () => {
    expect(budgetAdvice({ fitsInBudget: false, unlimited: false, totalTokens: 500, remainingBudget: 100 }))
      .toEqual({ code: 'exceeds_budget', totalTokens: 500, remainingTokens: 100 });
    expect(budgetAdvice({ fitsInBudget: true, unlimited: false, totalTokens: 60, remainingBudget: 100 }))
      .toEqual({ code: 'budget_nearly_used', totalTokens: 60, remainingTokens: 100, percentOfRemaining: 60 });
  });
});
