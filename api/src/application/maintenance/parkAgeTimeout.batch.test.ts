import { beforeEach, describe, expect, it, vi } from 'vitest';

let staleRows: Array<Record<string, unknown>> = [];
const { expireParkedRun, reportCaughtError } = vi.hoisted(() => ({
  expireParkedRun: vi.fn(),
  reportCaughtError: vi.fn(),
}));

vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({ select: () => ({ from: () => ({ where: () => Promise.resolve(staleRows) }) }) }),
}));
vi.mock('../swimlane/makeCoordinator', () => ({ makeSwimlaneCoordinator: () => ({ expireParkedRun }) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));

import { runParkAgeTimeoutSweep } from './parkAgeTimeout';

const env = { NEON_DATABASE_URL: 'postgres://fake', PARK_AGE_TIMEOUT_MS: 60_000 };
const row = (id: string) => ({ id, tenantId: 3, boardId: 'b', taskId: 1, awaitingWorkflowId: 'w' });

beforeEach(() => {
  expireParkedRun.mockReset();
  reportCaughtError.mockReset();
});

describe('runParkAgeTimeoutSweep per-row isolation', () => {
  it('regression: runParkAgeTimeoutSweep reports a throwing unpark with its ticket_run id and unparks the rest', async () => {
    staleRows = [row('a'), row('b')];
    expireParkedRun
      .mockRejectedValueOnce(new Error('unpark blew up'))
      .mockImplementationOnce(async (r: { id: string }) => ({ ...r, lifecycle: 'needs_attention' }));

    const res = await runParkAgeTimeoutSweep(env, 1_000_000_000);

    expect(res).toEqual({ stale: 2, unparked: 1 });
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]![1]).toMatchObject({
      source: 'application/maintenance/parkAgeTimeout.ts',
      operation: 'runParkAgeTimeoutSweep',
      context: { logMessage: 'unpark of ticket_run a failed' },
    });
  });
});
