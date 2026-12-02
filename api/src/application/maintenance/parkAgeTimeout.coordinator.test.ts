/**
 * AE-02 — the park-age sweep only SELECTS; the unpark is written by the
 * SwimlaneCoordinator. The fake db throws on any write, so a direct
 * `ticket_runs` / `swimlane_transitions` write would fail the sweep.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let staleRows: Array<Record<string, unknown>> = [];
const { expireParkedRun, reportCaughtError } = vi.hoisted(() => ({
  expireParkedRun: vi.fn(),
  reportCaughtError: vi.fn(),
}));

const writeForbidden = () => { throw new Error('direct write to run state outside the coordinator'); };
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({
    select: () => ({ from: () => ({ where: () => Promise.resolve(staleRows) }) }),
    update: writeForbidden,
    insert: writeForbidden,
    delete: writeForbidden,
  }),
}));
vi.mock('../swimlane/makeCoordinator', () => ({
  makeSwimlaneCoordinator: () => ({ expireParkedRun }),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));

import { runParkAgeTimeoutSweep } from './parkAgeTimeout';

const env = { NEON_DATABASE_URL: 'postgres://fake', PARK_AGE_TIMEOUT_MS: 60_000 };
const row = (id: string) => ({
  id, tenantId: 3, boardId: 'b', taskId: 1, currentSwimlaneId: 's', currentWorkflowId: null,
  awaitingWorkflowId: 'w', stageHistory: null, error: null,
});

beforeEach(() => {
  staleRows = [];
  expireParkedRun.mockReset();
  reportCaughtError.mockReset();
});

describe('runParkAgeTimeoutSweep routes every unpark through the coordinator', () => {
  it('hands each stale run to expireParkedRun with the timeout detail', async () => {
    staleRows = [row('a'), row('b')];
    expireParkedRun.mockImplementation(async (r: { id: string }) => ({ ...r, lifecycle: 'needs_attention' }));

    const res = await runParkAgeTimeoutSweep(env, 1_000_000_000);

    expect(res).toEqual({ stale: 2, unparked: 2 });
    expect(expireParkedRun.mock.calls.map(([r]) => r)).toEqual([row('a'), row('b')]);
    for (const [, detail] of expireParkedRun.mock.calls) {
      expect(detail).toMatch(/^Park-age timeout: parked on run_workflow > 1m/);
    }
  });

  it('does not count a run the coordinator reports as raced (null)', async () => {
    staleRows = [row('a'), row('b')];
    expireParkedRun.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'b' });

    await expect(runParkAgeTimeoutSweep(env, 1_000_000_000)).resolves.toEqual({ stale: 2, unparked: 1 });
  });

  it('reports a failed unpark and still processes the rest', async () => {
    staleRows = [row('a'), row('b')];
    const boom = new Error('illegal');
    expireParkedRun.mockRejectedValueOnce(boom).mockResolvedValueOnce({ id: 'b' });

    await expect(runParkAgeTimeoutSweep(env, 1_000_000_000)).resolves.toEqual({ stale: 2, unparked: 1 });
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]![0]).toBe(boom);
  });
});
