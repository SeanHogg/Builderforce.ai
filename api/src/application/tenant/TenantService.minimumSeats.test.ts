import { describe, expect, it, vi } from 'vitest';
import { TenantBillingCycle, TenantPlan } from '../../domain/shared/types';
import { Tenant } from '../../domain/tenant/Tenant';
import { TenantService } from './TenantService';

function service() {
  const tenant = Tenant.create('Acme', 'owner-1', 'acme');
  const createCheckoutSession = vi.fn(async () => ({ checkoutUrl: 'https://pay/x', sessionId: 'cs_1', externalCustomerId: undefined, externalSubscriptionId: undefined }));
  const repo = { findById: async () => tenant, update: async (t: Tenant) => t } as never;
  return { svc: new TenantService(repo, { createCheckoutSession } as never), createCheckoutSession };
}

const base = {
  targetPlan: TenantPlan.TEAMS as const,
  billingCycle: TenantBillingCycle.MONTHLY,
  billingEmail: 'a@b.co',
  currency: 'USD',
  unitAmountCents: 1_200,
  productName: 'Teams',
  successUrl: 'https://x/ok',
  cancelUrl: 'https://x/no',
};

describe('Teams seat minimum', () => {
  it('regression: the minimum is the published document\'s, passed in by the caller, not a table in the service', async () => {
    const { svc, createCheckoutSession } = service();
    await expect(svc.createCheckoutSession(1, { ...base, seats: 2, minimumSeats: 3 })).rejects.toThrow('Teams plan requires at least 3 seats');
    await expect(svc.createCheckoutSession(1, { ...base, seats: 4, minimumSeats: 5 })).rejects.toThrow('Teams plan requires at least 5 seats');
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it('defaults a Teams checkout to the published minimum seats', async () => {
    const { svc, createCheckoutSession } = service();
    await svc.createCheckoutSession(1, { ...base, minimumSeats: 3 });
    expect(createCheckoutSession).toHaveBeenCalledWith(expect.objectContaining({ seats: 3 }));
  });

  it('is not enforced on Pro, which is single-seat', async () => {
    const { svc, createCheckoutSession } = service();
    await svc.createCheckoutSession(1, { ...base, targetPlan: TenantPlan.PRO, minimumSeats: 3 });
    expect(createCheckoutSession).toHaveBeenCalledWith(expect.objectContaining({ seats: 1 }));
  });
});
