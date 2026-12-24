import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  plan: vi.fn(),
  balance: vi.fn(),
}));
vi.mock('../../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: h.plan }));
vi.mock('../../../infrastructure/auth/superadminFlag', () => ({ resolveIsSuperadmin: async () => false }));
vi.mock('../../../infrastructure/auth/usageLimitsExemptFlag', () => ({ resolveUsageLimitsExemptFlag: async () => false }));
vi.mock('../../credits/creditLedger', async (importActual) => ({
  ...(await importActual<typeof import('../../credits/creditLedger')>()),
  aiCreditsWallet: { balance: h.balance },
}));
vi.mock('../../../infrastructure/database/connection', async (importActual) => ({
  ...(await importActual<typeof import('../../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));

import { resolveCloudRouting } from './routing';
import type { Env } from '../../../env';

const env = {} as Env;
const snapshot = (over: Record<string, unknown> = {}) => ({
  effectivePlan: 'free', premiumOverride: false, cardValidated: true, tenantUsageOverride: null, ...over,
});

beforeEach(() => { h.plan.mockReset(); h.balance.mockReset(); });

describe('resolveCloudRouting — credit policy', () => {
  it('regression: a Free run is never paid-allowed, and reads no wallet', async () => {
    h.plan.mockResolvedValue(snapshot());
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ effectivePlan: 'free', paidModelsAllowed: false, premiumEntitled: false });
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('a paid plan with credits keeps paid models (fallback open)', async () => {
    h.plan.mockResolvedValue(snapshot({ effectivePlan: 'pro' }));
    h.balance.mockResolvedValue(30);
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ effectivePlan: 'pro', paidModelsAllowed: true });
  });

  it('regression: a paid plan at zero credits is closed', async () => {
    h.plan.mockResolvedValue(snapshot({ effectivePlan: 'pro' }));
    h.balance.mockResolvedValue(0);
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ paidModelsAllowed: false, premiumEntitled: false });
  });

  it('a failed plan read degrades to Free routing, closed', async () => {
    h.plan.mockRejectedValue(new Error('plan down'));
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ effectivePlan: 'free', paidModelsAllowed: false });
  });
});
