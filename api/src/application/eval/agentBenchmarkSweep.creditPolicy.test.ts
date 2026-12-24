import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const h = vi.hoisted(() => ({
  plan: vi.fn(),
  balance: vi.fn(),
  proxyFor: vi.fn((..._args: unknown[]) => ({ complete: async () => ({ resolvedModel: 'm' }) })),
  judge: vi.fn(),
}));

vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: h.plan }));
vi.mock('./gatewayJudge', () => ({ gatewayJudge: (...args: unknown[]) => { h.judge(...args); return async () => ''; } }));
vi.mock('./agentBenchmark', () => ({
  listCases: async () => [{ id: 1, slug: 'a', prompt: 'p1' }],
  recordAttempt: async () => undefined,
  scoreAnswer: async () => ({ score: 1 }),
}));
vi.mock('../credits/creditLedger', async (importActual) => ({
  ...(await importActual<typeof import('../credits/creditLedger')>()),
  aiCreditsWallet: { balance: h.balance },
}));
vi.mock('../../infrastructure/database/connection', async (importActual) => ({
  ...(await importActual<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));
vi.mock('../llm/LlmProxyService', () => ({
  llmProxyForPlan: h.proxyFor,
  readProxyChoice: async () => ({ content: 'answer' }),
}));

import { runTenantBenchmark } from './agentBenchmarkSweep';

const answerOptions = () => h.proxyFor.mock.calls.at(-1)![3];

beforeEach(() => { h.plan.mockReset(); h.balance.mockReset(); h.proxyFor.mockClear(); h.judge.mockClear(); });

describe('runTenantBenchmark — credit policy', () => {
  it("regression: a Free tenant's benchmark answers never reach the paid overflow", async () => {
    h.plan.mockResolvedValue({ effectivePlan: 'free', premiumOverride: false, tenantUsageOverride: null });
    expect(await runTenantBenchmark({} as Env, {} as Db, 5)).toBe(1);
    expect(answerOptions()).toEqual({ autoOnly: true, disablePaidOverflow: true });
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('regression: a paid tenant at zero credits is closed too', async () => {
    h.plan.mockResolvedValue({ effectivePlan: 'pro', premiumOverride: false, tenantUsageOverride: null });
    h.balance.mockResolvedValue(0);
    await runTenantBenchmark({} as Env, {} as Db, 5);
    expect(answerOptions()).toEqual({ autoOnly: true, disablePaidOverflow: true });
  });

  it('a paid tenant with credits keeps the paid fallback', async () => {
    h.plan.mockResolvedValue({ effectivePlan: 'pro', premiumOverride: false, tenantUsageOverride: null });
    h.balance.mockResolvedValue(20);
    await runTenantBenchmark({} as Env, {} as Db, 5);
    expect(answerOptions()).toEqual({ autoOnly: false, disablePaidOverflow: false });
  });

  it('regression: the judge gets the pass\'s credit flags — the wallet is read once per pass', async () => {
    h.plan.mockResolvedValue({ effectivePlan: 'pro', premiumOverride: false, tenantUsageOverride: null });
    h.balance.mockResolvedValue(0);
    await runTenantBenchmark({} as Env, {} as Db, 5);
    expect(h.judge).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tenantId: 5 }), { autoOnly: true, disablePaidOverflow: true });
    expect(h.balance).toHaveBeenCalledTimes(1);
  });
});
