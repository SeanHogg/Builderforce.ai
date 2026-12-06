import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../../env';

const mocks = vi.hoisted(() => ({ price: vi.fn() }));
vi.mock('../../../application/apiWallet/apiCallPricing', async (orig) => ({
  ...(await orig<typeof import('../../../application/apiWallet/apiCallPricing')>()),
  priceApiCall: (...a: unknown[]) => mocks.price(...a),
}));
vi.mock('../../../application/llm/callPricing', () => ({ pricingOfCall: async () => ({ prompt: 0.000001, completion: 0.000001 }) }));

import { apiAnswerHeaders, apiRouterHeaders } from './apiCallHeaders';

const env = {} as Env;
const apiCall = { keyId: 'k', requestNumber: 1, holdId: 'h', baselineModel: null as string | null };
const usage = { promptTokens: 1_000, completionTokens: 1_000, totalTokens: 2_000 };
const answer = (status = 200) => ({ resolvedModel: 'openai/gpt-4.1', usage, response: { ok: status < 300, status } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.price.mockResolvedValue({ lines: [{ reason: 'tokens', amountMinor: 3 }, { reason: 'request_fee', amountMinor: 1 }], cents: 4, router: null });
});

describe('apiRouterHeaders', () => {
  it('names the routed model and the baseline for a router call only', () => {
    expect(apiRouterHeaders({ baselineModel: null }, 'x/y')).toEqual({});
    expect(apiRouterHeaders({ baselineModel: 'a/b' }, 'x/y')).toEqual({
      'x-builderforce-routed-model': 'x/y', 'x-builderforce-baseline-model': 'a/b',
    });
  });
});

describe('apiAnswerHeaders', () => {
  it('reports the charge total and the lines the ledger is debited', async () => {
    const h = await apiAnswerHeaders(env, { plan: 'pro', result: answer(), apiCall });
    expect(h).toEqual({ 'x-builderforce-charged': '4', 'x-builderforce-charge-lines': 'tokens=3;request_fee=1' });
  });

  it('regression: a router call adds the routed model, the baseline cost and what routing saved, in USD', async () => {
    mocks.price.mockResolvedValue({
      lines: [{ reason: 'tokens', amountMinor: 1 }], cents: 1,
      router: { baselineModel: 'a/b', baselineCostMillicents: 100_000, routedCostMillicents: 10_000, savedMillicents: 90_000 },
    });
    const h = await apiAnswerHeaders(env, { plan: 'pro', result: answer(), apiCall: { ...apiCall, baselineModel: 'a/b' } });
    expect(h).toMatchObject({
      'x-builderforce-routed-model': 'openai/gpt-4.1',
      'x-builderforce-baseline-model': 'a/b',
      'x-builderforce-baseline-cost': '1.00000',
      'x-builderforce-saved': '0.90000',
    });
  });

  it('regression: a failed answer reports no charge (it charges nothing)', async () => {
    expect(await apiAnswerHeaders(env, { plan: 'pro', result: answer(502), apiCall })).toEqual({});
    expect(mocks.price).not.toHaveBeenCalled();
  });

  it('prices with the SAME inputs the debit uses: the vendor billed figure when reported', async () => {
    await apiAnswerHeaders(env, { plan: 'pro', result: { ...answer(), usage: { ...usage, billedCostUsd: 0.0002 } as never }, apiCall });
    expect(mocks.price.mock.calls[0]![1]).toMatchObject({ costUsdMillicents: 20, byoFunded: false });
  });
});
