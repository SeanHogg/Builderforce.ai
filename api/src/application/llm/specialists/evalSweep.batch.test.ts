import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';

const { listEvalCases, reportCaughtError } = vi.hoisted(() => ({
  listEvalCases: vi.fn(async (_db: unknown, _jobId: string): Promise<never[]> => []),
  reportCaughtError: vi.fn(),
}));

vi.mock('./evalCaseStore', () => ({ listEvalCases, storeReferenceOutput: vi.fn(async () => undefined) }));
vi.mock('./admissionStore', () => ({ recordAdmissionVerdict: vi.fn(), SPECIALIST_ADMISSIONS_CACHE_KEY: 'k' }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError }));

import { runSpecialistEvalSweep } from './evalSweep';
import { SPECIALIST_JOBS } from './registry';

const ON = { COST_LEVER_E2_SPECIALISTS: 'on' } as unknown as Env;
const ports = { complete: vi.fn(async () => null), judgeFor: () => async () => '', now: () => new Date('2026-10-26T08:00:00Z') };

beforeEach(() => vi.clearAllMocks());

describe('runSpecialistEvalSweep per-job isolation', () => {
  it('regression: runSpecialistEvalSweep isolates a throwing job and reports it, the rest are evaluated', async () => {
    const failing = SPECIALIST_JOBS[0]!.id;
    listEvalCases.mockImplementation(async (_db, jobId) => {
      if (jobId === failing) throw new Error('store down');
      return [];
    });
    const result = await runSpecialistEvalSweep(ON, {} as Db, ports);
    expect(result.jobs.map((j) => j.jobId)).not.toContain(failing);
    expect(result.jobs).toHaveLength(SPECIALIST_JOBS.length - 1);
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'evaluateJob', context: { jobId: failing } });
  });
});
