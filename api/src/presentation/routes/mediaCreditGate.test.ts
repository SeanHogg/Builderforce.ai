import { describe, it, expect, vi } from 'vitest';

const reportCaughtError = vi.fn();
vi.mock('../../application/observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => reportCaughtError(...a) }));
vi.mock('../../application/llm/mediaCredits', () => ({
  mediaCreditExceeded: () => false,
  mediaUnitsUsedTodayIn: async () => { throw new Error('db down'); },
}));

import { enforceMediaCreditCap, type MediaCreditPolicy } from './mediaCreditGate';

describe('enforceMediaCreditCap', () => {
  it('regression: a gate outage fails open AND is reported', async () => {
    const policy = { code: 'x', dailyLimit: () => 5, message: () => 'm' } as unknown as MediaCreditPolicy;
    const access = { isSuperadmin: false, tenantId: 7, effectivePlan: 'free' } as never;
    const res = await enforceMediaCreditCap({ env: {} } as never, access, policy);
    expect(res).toBeNull();
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
  });
});
