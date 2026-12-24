import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  plan: vi.fn(),
  balance: vi.fn(),
  proxyFor: vi.fn((..._args: unknown[]) => ({})),
}));
vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: h.plan }));
vi.mock('./tenantProviderKeyService', async (importActual) => ({
  ...(await importActual<typeof import('./tenantProviderKeyService')>()),
  resolveTenantLlmCredentials: async () => ({
    anthropicOAuthToken: null, openaiCodexAuth: null, xaiOAuthToken: null, vendorKeys: {},
    configuredProviders: [], unresolvedReasons: {}, vendorPriority: [], alertedVendors: [],
    providerPriorities: [], openRouterConnections: [], openRouterModelKeys: {}, registeredModels: [],
  }),
}));
vi.mock('../credits/creditLedger', async (importActual) => ({
  ...(await importActual<typeof import('../credits/creditLedger')>()),
  aiCreditsWallet: { balance: h.balance },
}));
vi.mock('../../infrastructure/database/connection', async (importActual) => ({
  ...(await importActual<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));
vi.mock('./LlmProxyService', async (importActual) => ({
  ...(await importActual<typeof import('./LlmProxyService')>()),
  llmProxyForPlan: h.proxyFor,
}));

import { tenantProxyForPlan } from './tenantProxy';
import type { Env } from '../../env';

const env = {} as Env;
const optionsPassed = () => h.proxyFor.mock.calls.at(-1)![3] as Record<string, unknown>;

beforeEach(() => { h.plan.mockReset(); h.balance.mockReset(); h.proxyFor.mockClear(); });

describe('tenantProxyForPlan — credit policy', () => {
  it('regression: a Free tenant proxy closes Auto and the paid overflow', async () => {
    h.plan.mockResolvedValue({ effectivePlan: 'free', premiumOverride: false, tenantUsageOverride: null });
    await tenantProxyForPlan(env, 3);
    expect(optionsPassed()).toMatchObject({ autoOnly: true, disablePaidOverflow: true });
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('a paid tenant with credits keeps the paid fallback', async () => {
    h.plan.mockResolvedValue({ effectivePlan: 'pro', premiumOverride: false, tenantUsageOverride: null });
    h.balance.mockResolvedValue(12);
    await tenantProxyForPlan(env, 3);
    expect(optionsPassed().autoOnly).toBeUndefined();
    expect(optionsPassed().disablePaidOverflow).toBeUndefined();
  });

  it('regression: a paid tenant at zero credits is closed', async () => {
    h.plan.mockResolvedValue({ effectivePlan: 'pro', premiumOverride: false, tenantUsageOverride: null });
    h.balance.mockResolvedValue(0);
    await tenantProxyForPlan(env, 3);
    expect(optionsPassed()).toMatchObject({ autoOnly: true, disablePaidOverflow: true });
  });

  it("a caller's own disablePaidOverflow still closes a funded tenant's overflow", async () => {
    h.plan.mockResolvedValue({ effectivePlan: 'pro', premiumOverride: false, tenantUsageOverride: null });
    h.balance.mockResolvedValue(12);
    await tenantProxyForPlan(env, 3, { disablePaidOverflow: true });
    expect(optionsPassed()).toMatchObject({ disablePaidOverflow: true });
  });

  it('regression: a pre-resolved plan keeps its unlimited usage override (unmetered, no wallet read)', async () => {
    await tenantProxyForPlan(env, 3, { plan: { effectivePlan: 'free', premiumOverride: false, tenantUsageOverride: -1 } });
    expect(h.plan).not.toHaveBeenCalled();
    expect(h.balance).not.toHaveBeenCalled();
    expect(optionsPassed().autoOnly).toBeUndefined();
    expect(optionsPassed().disablePaidOverflow).toBeUndefined();
  });
});
