import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ raise: vi.fn(async () => 'raised'), report: vi.fn(), drift: vi.fn() }));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('../alerts/systemAlert', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../alerts/systemAlert')>()),
  raiseSystemAlert: mocks.raise,
}));
vi.mock('./driftReport', () => ({ buildTenantDriftReport: mocks.drift }));
vi.mock('../shared/runTelemetryDatabase', () => ({ runTelemetryDatabase: (db: unknown) => db }));

import { runEvalDriftSweep } from './runEvalDriftSweep';

const tenantsDb = (ids: Array<number | null>) => {
  const chain = {
    select: () => chain, from: () => chain, where: () => chain,
    groupBy: async () => ids.map((tenantId) => ({ tenantId })),
  };
  return chain as never;
};
const drifting = [{ group: 'docs:m', samples: 30, result: { severity: 'alert', delta: -0.2, zScore: -3, psi: 0.4 } }];

beforeEach(() => {
  mocks.raise.mockClear();
  mocks.report.mockClear();
  mocks.drift.mockReset();
});

describe('runEvalDriftSweep per-tenant isolation', () => {
  it('regression: runEvalDriftSweep isolates a throwing tenant, reports it, and still alerts the next tenant', async () => {
    mocks.drift.mockRejectedValueOnce(new Error('report blew up')).mockResolvedValueOnce({ drifting });

    await runEvalDriftSweep({} as never, tenantsDb([4, 5]));

    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/eval/runEvalDriftSweep.ts',
      operation: 'runEvalDriftSweep',
      context: { logMessage: 'tenant=4 failed' },
    });
    expect(mocks.raise).toHaveBeenCalledTimes(1);
    expect(mocks.raise).toHaveBeenCalledWith({}, expect.anything(), expect.objectContaining({ tenantId: 5 }));
  });

  it('regression: runEvalDriftSweep skips a null tenant id without building a report for it', async () => {
    mocks.drift.mockResolvedValue({ drifting: [] });
    await runEvalDriftSweep({} as never, tenantsDb([null, 7]));
    expect(mocks.drift).toHaveBeenCalledTimes(1);
    expect(mocks.drift.mock.calls[0]![1]).toBe(7);
  });
});
