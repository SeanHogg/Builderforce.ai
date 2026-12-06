import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ totals: vi.fn(), report: vi.fn() }));
vi.mock('./tokenUsage', () => ({ getTenantUsageTotalsForEnv: (...a: unknown[]) => mocks.totals(...a) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => mocks.report(...a) }));

import { isDailyCapExhausted } from './dailyCapGate';

const env = {} as never;
const base = { env, tenantId: 7, source: 'test', operation: 'op' } as const;

describe('isDailyCapExhausted', () => {
  beforeEach(() => { mocks.totals.mockReset(); mocks.report.mockReset(); });

  it('is never exhausted for an unlimited (negative) cap, without reading totals', async () => {
    await expect(isDailyCapExhausted({ ...base, cap: -1, bucket: 'premiumMillicents' })).resolves.toBe(false);
    expect(mocks.totals).not.toHaveBeenCalled();
  });

  it('compares the chosen bucket against the cap', async () => {
    mocks.totals.mockResolvedValue({ paidOverflowMillicents: 10, premiumMillicents: 500 });
    await expect(isDailyCapExhausted({ ...base, cap: 500, bucket: 'premiumMillicents' })).resolves.toBe(true);
    await expect(isDailyCapExhausted({ ...base, cap: 500, bucket: 'paidOverflowMillicents' })).resolves.toBe(false);
  });

  it('regression: a failing totals read is reported and fails open', async () => {
    const boom = new Error('db down');
    mocks.totals.mockRejectedValue(boom);
    await expect(isDailyCapExhausted({ ...base, cap: 100, bucket: 'premiumMillicents' })).resolves.toBe(false);
    expect(mocks.report).toHaveBeenCalledWith(boom, { source: 'test', operation: 'op' });
  });
});
