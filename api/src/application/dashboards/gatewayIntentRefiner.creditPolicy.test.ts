/**
 * The dashboard intent refiner is routed by the tenant's credit policy: no paid model
 * (and no paid overflow) for a tenant that cannot fund one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  balance: vi.fn(),
  reported: [] as unknown[],
  proxyFor: vi.fn((..._args: unknown[]) => ({ complete: async () => ({}) })),
}));
vi.mock('../credits/creditLedger', async (importActual) => ({
  ...(await importActual<typeof import('../credits/creditLedger')>()),
  aiCreditsWallet: { balance: h.balance },
}));
vi.mock('../../infrastructure/database/connection', async (importActual) => ({
  ...(await importActual<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (e: unknown) => { h.reported.push(e); } }));
vi.mock('../llm/LlmProxyService', async (importActual) => ({
  ...(await importActual<typeof import('../llm/LlmProxyService')>()),
  llmProxyForPlan: h.proxyFor,
  readProxyChoice: async () => ({ content: 'mrr' }),
}));

import { gatewayIntentRefiner } from './gatewayIntentRefiner';
import type { Env } from '../../env';

const env = {} as Env;
const lastOptions = () => h.proxyFor.mock.calls.at(-1)![3];
const refine = (effectivePlan: 'free' | 'pro', tenantUsageOverride: number | null = null) =>
  gatewayIntentRefiner(env, { tenantId: 9, effectivePlan, premiumOverride: false, tenantUsageOverride })('how are we doing', ['mrr']);

beforeEach(() => { h.balance.mockReset(); h.proxyFor.mockClear(); h.reported.length = 0; });

describe('gatewayIntentRefiner — credit policy', () => {
  it('regression: a Free tenant refines with Auto and the paid overflow closed, reading no wallet', async () => {
    expect(await refine('free')).toBe('mrr');
    expect(lastOptions()).toEqual({ autoOnly: true, disablePaidOverflow: true });
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('regression: a paid tenant at zero credits is closed too', async () => {
    h.balance.mockResolvedValue(0);
    await refine('pro');
    expect(lastOptions()).toEqual({ autoOnly: true, disablePaidOverflow: true });
  });

  it('regression: a wallet outage fails closed (reported), never onto operator money', async () => {
    h.balance.mockRejectedValue(new Error('wallet down'));
    await refine('pro');
    expect(lastOptions()).toEqual({ autoOnly: true, disablePaidOverflow: true });
    expect(h.reported).toHaveLength(1);
  });

  it('a funded paid tenant keeps the paid fallback', async () => {
    h.balance.mockResolvedValue(30);
    await refine('pro');
    expect(lastOptions()).toEqual({ autoOnly: false, disablePaidOverflow: false });
  });

  it('an unlimited usage override is unmetered', async () => {
    await refine('free', -1);
    expect(lastOptions()).toEqual({ autoOnly: false, disablePaidOverflow: false });
    expect(h.balance).not.toHaveBeenCalled();
  });
});
