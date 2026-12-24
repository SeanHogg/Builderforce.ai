import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const { reportCaughtError, listCases, recordAttempt, scoreAnswer, complete } = vi.hoisted(() => ({
  reportCaughtError: vi.fn(),
  listCases: vi.fn(),
  recordAttempt: vi.fn(async (..._a: unknown[]) => undefined),
  scoreAnswer: vi.fn(async (..._a: unknown[]) => ({ score: 1 })),
  complete: vi.fn(),
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: async () => ({ effectivePlan: 'pro', premiumOverride: false }) }));
vi.mock('./gatewayJudge', () => ({ gatewayJudge: () => async () => '' }));
vi.mock('../credits/tenantCreditPolicy', () => ({ tenantCreditRouting: async () => ({ autoOnly: false, disablePaidOverflow: false }) }));
vi.mock('./agentBenchmark', () => ({ listCases, recordAttempt, scoreAnswer }));
vi.mock('../llm/LlmProxyService', () => ({
  llmProxyForPlan: () => ({ complete }),
  readProxyChoice: async () => ({ content: 'answer' }),
}));

import { runTenantBenchmark } from './agentBenchmarkSweep';

beforeEach(() => {
  vi.clearAllMocks();
  listCases.mockResolvedValue([
    { id: 1, slug: 'a', prompt: 'p1' },
    { id: 2, slug: 'b', prompt: 'p2' },
    { id: 3, slug: 'c', prompt: 'p3' },
  ]);
});

describe('runTenantBenchmark per-case isolation', () => {
  it('regression: runTenantBenchmark isolates a throwing case and reports it as a warning, the rest are recorded', async () => {
    complete
      .mockResolvedValueOnce({ resolvedModel: 'm' })
      .mockRejectedValueOnce(new Error('model down'))
      .mockResolvedValueOnce({ resolvedModel: 'm' });
    const attempts = await runTenantBenchmark({} as Env, {} as Db, 7);
    expect(attempts).toBe(2);
    expect(recordAttempt).toHaveBeenCalledTimes(2);
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]![1]).toMatchObject({
      operation: 'runTenantBenchmark',
      level: 'warning',
      context: { details: { tenantId: 7, caseSlug: 'b' } },
    });
  });
});
