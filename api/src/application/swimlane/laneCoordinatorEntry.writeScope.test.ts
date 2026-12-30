/**
 * Round 7, M7: a write-scoped ticket never enters a coordinator stage. `tryCoordinatorLaneEntry`
 * answers `not_applicable`, so `routeLaneEntry` hands it to the cloud dispatcher
 * (`maybeAutoRunOnLaneEntry`), the one path whose run host enforces the scope.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { RuntimeService } from '../runtime/RuntimeService';

const mocks = vi.hoisted(() => ({
  readLaneRouting: vi.fn(),
  invalidateLaneRouting: vi.fn(),
  enterLaneForTask: vi.fn(),
  admitStageEntry: vi.fn(),
  recordStageRefusal: vi.fn(),
}));
vi.mock('./laneRouting', () => ({ readLaneRouting: mocks.readLaneRouting }));
vi.mock('./laneRoutingCache', () => ({ invalidateLaneRouting: mocks.invalidateLaneRouting }));
vi.mock('./makeCoordinator', () => ({ makeSwimlaneCoordinator: () => ({ enterLaneForTask: mocks.enterLaneForTask }) }));
vi.mock('./laneCoordinatorAdmission', () => ({ admitStageEntry: mocks.admitStageEntry, recordStageRefusal: mocks.recordStageRefusal }));
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: vi.fn(),
}));

import { tryCoordinatorLaneEntry } from './laneCoordinatorEntry';
import { reportCaughtError } from '../observability/caughtErrorReporter';

const env = {} as Env;
const runtime = {} as RuntimeService;
const args = { tenantId: 1, projectId: 11, taskId: 169, status: 'in_progress', submittedBy: 'system:auto-exec' };

/** A two-agent lane: one the simple executor cannot express, so it needs the coordinator. */
const routing = {
  tenantId: 1, boardId: 'board-1', lifecycleManaged: false,
  lanes: [{
    id: 'id-in_progress', key: 'in_progress', gate: 'auto', isTerminal: false, successPolicy: 'all', successThreshold: null,
    actionType: null, executionMode: 'sequential', runtimes: ['cloud', 'cloud'],
  }],
};

/** A db whose ticket read answers the live row (or throws). */
function dbWithTicket(row: { status: string; writePaths: unknown } | Error): Db {
  return {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => { if (row instanceof Error) throw row; return [row]; } }) }) }),
  } as unknown as Db;
}

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  vi.mocked(reportCaughtError).mockClear();
  mocks.readLaneRouting.mockResolvedValue(routing);
  mocks.admitStageEntry.mockResolvedValue({ admitted: true });
  mocks.enterLaneForTask.mockResolvedValue({ id: 'run-1' });
});

describe('tryCoordinatorLaneEntry — write scope', () => {
  it('regression: a write-scoped ticket skips the coordinator — not_applicable, no stage, no admission', async () => {
    const out = await tryCoordinatorLaneEntry(env, dbWithTicket({ status: 'in_progress', writePaths: ['.builderforce/conversion/proposed/'] }), runtime, args);
    expect(out).toBe('not_applicable');
    expect(mocks.enterLaneForTask).not.toHaveBeenCalled();
    expect(mocks.admitStageEntry).not.toHaveBeenCalled();
  });

  it('regression: an empty stored scope (allows nothing) still skips the coordinator', async () => {
    const out = await tryCoordinatorLaneEntry(env, dbWithTicket({ status: 'in_progress', writePaths: [] }), runtime, args);
    expect(out).toBe('not_applicable');
    expect(mocks.enterLaneForTask).not.toHaveBeenCalled();
  });

  it('an unscoped ticket on the same lane still enters the stage', async () => {
    const out = await tryCoordinatorLaneEntry(env, dbWithTicket({ status: 'in_progress', writePaths: null }), runtime, args);
    expect(out).toBe('started');
    expect(mocks.enterLaneForTask).toHaveBeenCalledWith('board-1', 169, 1, 'in_progress');
  });

  it('regression: a failed live read is reported, not swallowed (the caller lane is kept)', async () => {
    const out = await tryCoordinatorLaneEntry(env, dbWithTicket(new Error('db down')), runtime, args);
    expect(out).toBe('started');
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'readLiveTicket' }));
  });
});
