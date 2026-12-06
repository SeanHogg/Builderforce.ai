import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const { listImportWorklist } = vi.hoisted(() => ({ listImportWorklist: vi.fn(async (..._a: unknown[]) => [] as never[]) }));

vi.mock('./importWorklist', () => ({ listImportWorklist }));
vi.mock('./resolveBoardUrls', () => ({
  resolveDistributionUrl: vi.fn(),
  runUrlResolutionPass: vi.fn(async () => ({ checked: 0, linked: 0 })),
}));

import { runApplicantImportSweep } from './importBoardApplicants';
import { BATCH_SIZES } from '../operations/batchSizes';

beforeEach(() => vi.clearAllMocks());

describe('runApplicantImportSweep batch size', () => {
  it('regression: runApplicantImportSweep asks the worklist for an explicit batchSize of distributions', async () => {
    await runApplicantImportSweep({} as Db, {} as Env, undefined, { batchSize: 7 });
    expect(listImportWorklist.mock.calls[0]![2]).toBe(7);
  });

  it('regression: runApplicantImportSweep defaults to the job-board-applicant-import entry of BATCH_SIZES', async () => {
    await runApplicantImportSweep({} as Db, {} as Env);
    expect(listImportWorklist.mock.calls[0]![2]).toBe(BATCH_SIZES['job-board-applicant-import']);
  });
});
