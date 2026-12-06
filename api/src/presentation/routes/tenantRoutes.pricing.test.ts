import { describe, expect, it } from 'vitest';
import { TenantService } from '../../application/tenant/TenantService';
import { DEFAULT_PRICING_DOCUMENT, pricingSummary } from '../../application/tenant/pricingConfiguration';
import { createTenantRoutes } from './tenantRoutes';

describe('GET /api/tenants/pricing contract', () => {
  it('is public and returns the published prices, with no feature prose', async () => {
    const db = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) };
    const app = createTenantRoutes({} as TenantService, db as never);
    const response = await app.request('/pricing');
    expect(response.status).toBe(200);

    const body = await response.json() as { pricing: unknown; plans: Array<{ id: string; monthly: number; features?: string[] }> };
    expect(body.pricing).toEqual(pricingSummary(DEFAULT_PRICING_DOCUMENT));
    expect(body.plans.find((plan) => plan.id === 'pro')?.monthly).toBe(15);
    expect(body.plans.every((plan) => plan.features === undefined)).toBe(true);
    expect(response.headers.get('cache-control')).toContain('public');
  });
});
