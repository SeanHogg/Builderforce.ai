import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  balance: vi.fn(),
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
vi.mock('../llm/LlmProxyService', async (importActual) => ({
  ...(await importActual<typeof import('../llm/LlmProxyService')>()),
  llmProxyForPlan: h.proxyFor,
  readProxyChoice: async () => ({ content: 'verdict' }),
}));

import { gatewayJudge } from './gatewayJudge';
import { gatewayIntentRefiner } from '../dashboards/gatewayIntentRefiner';
import type { Env } from '../../env';

const env = {} as Env;
const lastOptions = () => h.proxyFor.mock.calls.at(-1)![3];

beforeEach(() => { h.balance.mockReset(); h.proxyFor.mockClear(); });

describe('gatewayJudge / gatewayIntentRefiner — credit policy', () => {
  it('regression: a Free tenant is judged with the paid overflow closed', async () => {
    await gatewayJudge(env, { tenantId: 4, effectivePlan: 'free', premiumOverride: false })('judge this');
    expect(lastOptions()).toEqual({ autoOnly: true, disablePaidOverflow: true });
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('a paid tenant with credits keeps the paid fallback', async () => {
    h.balance.mockResolvedValue(9);
    await gatewayJudge(env, { tenantId: 4, effectivePlan: 'pro', premiumOverride: false })('judge this');
    expect(lastOptions()).toEqual({ autoOnly: false, disablePaidOverflow: false });
  });

  it('pre-resolved credit flags are used as given — no wallet read per verdict', async () => {
    const judge = gatewayJudge(env, { tenantId: 4, effectivePlan: 'pro', premiumOverride: false }, { autoOnly: true, disablePaidOverflow: true });
    await judge('one');
    await judge('two');
    expect(lastOptions()).toEqual({ autoOnly: true, disablePaidOverflow: true });
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('regression: the dashboard intent refiner for a Free tenant closes the paid overflow', async () => {
    await gatewayIntentRefiner(env, { tenantId: 4, effectivePlan: 'free', premiumOverride: false })('how are we doing', ['mrr']);
    expect(lastOptions()).toEqual({ autoOnly: true, disablePaidOverflow: true });
  });
});
