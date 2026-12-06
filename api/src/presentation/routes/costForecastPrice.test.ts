/**
 * The cost forecast prices a paid plan at the catalog's budget-class reference model — not a
 * rate typed into the route.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 8); c.set('userId', 'u-1'); await next(); },
}));
vi.mock('../../application/llm/tenantTokenAvailability', () => ({
  resolveTenantTokenLimits: vi.fn(async () => ({ dailyLimit: -1, effectivePlan: 'pro' })),
}));
vi.mock('../../application/tenant/tenantPlanSnapshot', () => ({
  loadTenantPlanRow: vi.fn(async () => ({ plan: 'pro', billingStatus: 'active' })),
  effectivePlanOf: vi.fn(() => 'pro'),
}));
vi.mock('../../application/llm/tokenUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/tokenUsage')>()),
  sumTenantTextTokens: vi.fn(async () => 0),
}));

import { planningPerMillion, perMillionToPerToken } from '@builderforce/model-catalog';
import { TenantPlan } from '../../domain/shared/types';
import { createCostForecastRoutes, estimateCostPerToken } from './costForecastRoutes';

describe('cost forecast price', () => {
  it('regression: paid plans price at the catalog budget class; free is $0', () => {
    const expected = perMillionToPerToken(planningPerMillion('budget'));
    expect(estimateCostPerToken(TenantPlan.PRO)).toBe(expected);
    expect(estimateCostPerToken(TenantPlan.TEAMS)).toBe(expected);
    expect(estimateCostPerToken(TenantPlan.FREE)).toBe(0);
    expect(expected).toBeGreaterThan(0);
  });

  it('regression: the route reports estimatedCostUsd = totalTokens x the catalog rate', async () => {
    const res = await createCostForecastRoutes({} as any).request('/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ context: ['fix the login bug'] }),
    });
    const { estimate } = await res.json() as any;
    const rate = perMillionToPerToken(planningPerMillion('budget'));
    expect(estimate.estimatedCostUsd).toBe(parseFloat((estimate.totalTokens * rate).toFixed(6)));
  });
});
