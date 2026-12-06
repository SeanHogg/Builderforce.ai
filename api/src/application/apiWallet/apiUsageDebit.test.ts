import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const mocks = vi.hoisted(() => ({
  price: vi.fn(),
  settle: vi.fn(),
  release: vi.fn(),
  addSpent: vi.fn(),
  after: vi.fn(),
  report: vi.fn(),
}));

vi.mock('../tenant/tenantPlanSnapshot', () => ({ loadTenantPlanRow: async () => ({}), effectivePlanOf: () => 'pro' }));
vi.mock('./apiCallPricing', () => ({ priceApiCall: (...a: unknown[]) => mocks.price(...a) }));
vi.mock('./apiLedger', () => ({
  settleApiUsage: (...a: unknown[]) => mocks.settle(...a),
  releaseApiHold: (...a: unknown[]) => mocks.release(...a),
}));
vi.mock('./apiCounters', () => ({ addKeySpentCents: (...a: unknown[]) => mocks.addSpent(...a) }));
vi.mock('../billing/apiWallet/apiWalletEvents', () => ({ scheduleAfterApiSettle: (...a: unknown[]) => mocks.after(...a) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => mocks.report(...a) }));

import { debitApiUsageRow, type ApiUsageDebitRow } from './apiUsageDebit';

const db = {} as Db;
const env = {} as Env;
const usage = { promptTokens: 10, completionTokens: 5, totalTokens: 15 };
const row = (outcome: 'ok' | 'failed' | 'caller_error' = 'ok'): ApiUsageDebitRow => ({
  tenantId: 4, model: 'openai/gpt-4.1', usage: usage as never, byo: false,
  apiCall: { keyId: 'k1', requestNumber: 1, holdId: 'h1', baselineModel: null, outcome },
});
const lines = [{ reason: 'tokens', amountMinor: 3 }, { reason: 'request_fee', amountMinor: 1 }];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.price.mockResolvedValue({ lines, cents: 4, router: null });
  mocks.settle.mockResolvedValue({ replayed: false });
});

describe('debitApiUsageRow', () => {
  it('settles the priced lines against the hold, keyed by the usage row id, and counts the key spend', async () => {
    await debitApiUsageRow(db, env, 77, row(), 2_500);
    expect(mocks.settle).toHaveBeenCalledWith(db, env, expect.objectContaining({ tenantId: 4, usageRowId: 77, holdId: 'h1', lines }));
    expect(mocks.addSpent).toHaveBeenCalledWith(env, 'k1', 4);
    expect(mocks.after).toHaveBeenCalledTimes(1);
  });

  it('regression: a failed vendor call charges nothing and releases the hold', async () => {
    mocks.price.mockResolvedValue({ lines: [], cents: 0, router: null });
    await debitApiUsageRow(db, env, 78, row('failed'), 0);
    expect(mocks.release).toHaveBeenCalledWith(db, env, 4, 'h1');
    expect(mocks.settle).not.toHaveBeenCalled();
    expect(mocks.addSpent).not.toHaveBeenCalled();
  });

  it('regression: a caller error is priced as such (the request fee only)', async () => {
    mocks.price.mockResolvedValue({ lines: [{ reason: 'request_fee', amountMinor: 1 }], cents: 1, router: null });
    await debitApiUsageRow(db, env, 79, row('caller_error'), 0);
    expect(mocks.price.mock.calls[0]![1]).toMatchObject({ call: { outcome: 'caller_error' } });
    expect(mocks.settle.mock.calls[0]![2].lines).toEqual([{ reason: 'request_fee', amountMinor: 1 }]);
  });

  it('regression: a replayed settle adds the key spend and fires the settle hook once, not twice', async () => {
    mocks.settle.mockResolvedValue({ replayed: true });
    await debitApiUsageRow(db, env, 77, row(), 2_500);
    expect(mocks.addSpent).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it('a router call stamps the baseline and the savings on the ledger lines', async () => {
    mocks.price.mockResolvedValue({
      lines, cents: 4,
      router: { baselineModel: 'a/b', baselineCostMillicents: 9_000, routedCostMillicents: 1_000, savedMillicents: 8_000 },
    });
    await debitApiUsageRow(db, env, 80, row(), 1_000);
    expect(mocks.settle.mock.calls[0]![2].metadata).toMatchObject({ baselineModel: 'a/b', savedMillicents: 8_000, model: 'openai/gpt-4.1' });
  });

  it('regression: a failing debit is reported, never thrown (the row is already written)', async () => {
    mocks.settle.mockRejectedValue(new Error('ledger down'));
    await expect(debitApiUsageRow(db, env, 81, row(), 1)).resolves.toBeUndefined();
    expect(mocks.report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'apiUsageDebit' }));
  });
});
