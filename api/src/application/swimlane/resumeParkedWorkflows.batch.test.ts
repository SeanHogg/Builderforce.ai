import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  settled: vi.fn(),
  report: vi.fn(),
  rows: [] as Array<{ workflowId: string | null; status: string }>,
  limits: [] as number[],
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('./makeCoordinator', () => ({ makeSwimlaneCoordinator: () => ({ onSpawnedWorkflowSettled: mocks.settled }) }));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: () => ({ limit: async (n: number) => { mocks.limits.push(n); return mocks.rows.slice(0, n); } }),
        }),
      }),
    }),
  }),
}));

import { runParkedWorkflowSweep } from './resumeParkedWorkflows';

const env = { NEON_DATABASE_URL: 'postgres://fake' };

beforeEach(() => {
  mocks.settled.mockReset();
  mocks.report.mockClear();
  mocks.limits = [];
  mocks.rows = [];
});

describe('runParkedWorkflowSweep', () => {
  it('regression: runParkedWorkflowSweep isolates a throwing resume, counts it, reports it, and resumes the rest', async () => {
    mocks.rows = [{ workflowId: 'w1', status: 'completed' }, { workflowId: 'w2', status: 'completed' }];
    mocks.settled.mockRejectedValueOnce(new Error('resume blew up')).mockResolvedValueOnce({ id: 'run' });

    const r = await runParkedWorkflowSweep(env);

    expect(r).toEqual({ parked: 2, resumed: 1, errors: 1 });
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/swimlane/resumeParkedWorkflows.ts',
      operation: 'runParkedWorkflowSweep',
      context: { logMessage: 'resume for workflow w1 failed' },
    });
  });

  it('regression: runParkedWorkflowSweep bounds its read and reports pending when more are waiting', async () => {
    mocks.rows = Array.from({ length: 250 }, (_, i) => ({ workflowId: `w${i}`, status: 'completed' }));
    mocks.settled.mockResolvedValue({ id: 'run' });

    const r = await runParkedWorkflowSweep(env);

    expect(mocks.limits).toEqual([201]);
    expect(r).toMatchObject({ parked: 200, resumed: 200, pending: 1 });
  });

  it('regression: runParkedWorkflowSweep skips a row with no workflow id', async () => {
    mocks.rows = [{ workflowId: null, status: 'completed' }];
    const r = await runParkedWorkflowSweep(env);
    expect(mocks.settled).not.toHaveBeenCalled();
    expect(r).toEqual({ parked: 1, resumed: 0, errors: 0 });
  });
});
