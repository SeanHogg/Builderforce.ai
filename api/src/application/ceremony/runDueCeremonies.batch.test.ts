import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  selectDue: vi.fn(),
  rearm: vi.fn(async (..._args: unknown[]) => undefined),
  report: vi.fn(),
  policy: vi.fn(),
  conclude: vi.fn(),
  selectCalls: 0,
  staleRows: [] as unknown[],
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('../schedule/dueSchedules', () => ({
  selectDue: mocks.selectDue,
  armNextRun: () => ({ nextRunAt: new Date(), invalid: false }),
  rearmSchedule: mocks.rearm,
}));
vi.mock('../manager/ManagerService', () => ({ getEffectiveManagerPolicy: mocks.policy }));
vi.mock('./concludeCeremony', () => ({ concludeCeremonySession: mocks.conclude }));
vi.mock('./ceremonyNotifier', () => ({ notifyCeremonyOpened: vi.fn() }));
vi.mock('./ceremonyMeeting', () => ({ ensureCeremonyMeeting: vi.fn() }));
vi.mock('../metrics/workforceMetrics', () => ({ readMemberMetrics: async () => [] }));

import { runCeremonyReaper, runDueCeremonies } from './runDueCeremonies';

/** Thenable chain: resolves `rows`, or rejects when `fail` is set. */
function chain(rows: unknown[], fail = false) {
  const self: Record<string, unknown> = {};
  for (const m of ['from', 'where', 'orderBy', 'limit']) self[m] = () => self;
  self.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
    (fail ? Promise.reject(new Error('select blew up')) : Promise.resolve(rows)).then(resolve, reject);
  return self;
}

const schedule = (id: string) => ({
  id, tenantId: 1, segmentId: null, projectId: 7, kind: 'standup', cron: '0 9 * * 1-5', timezone: 'UTC',
  participantScope: 'roster', participants: '[]', maxParticipants: 25, turnMode: null, turnSeconds: null,
});

const stale = (id: string) => ({ id, tenantId: 1, projectId: 7 });

beforeEach(() => {
  mocks.selectCalls = 0;
  mocks.report.mockClear();
  mocks.rearm.mockClear();
  mocks.selectDue.mockReset();
  mocks.policy.mockReset();
  mocks.conclude.mockReset();
});

describe('runDueCeremonies per-row isolation', () => {
  it('regression: a throwing schedule is counted and reported, the next one still runs, and BOTH watermarks advance', async () => {
    mocks.selectDue.mockResolvedValue([schedule('a'), schedule('b')]);
    // First live-session read throws (schedule a); the second finds one live (schedule b -> skipped).
    const db = {
      select: () => {
        mocks.selectCalls += 1;
        return mocks.selectCalls === 1 ? chain([], true) : chain([{ id: 'live' }]);
      },
    };

    const r = await runDueCeremonies({} as never, db as never);

    expect(r).toEqual({ due: 2, opened: 0, skipped: 1, errors: 1 });
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/ceremony/runDueCeremonies.ts',
      operation: 'runDueCeremonies',
      context: { logMessage: 'schedule a failed' },
    });
    expect(mocks.rearm).toHaveBeenCalledTimes(2);
    expect(mocks.rearm.mock.calls[0]![3]).toMatchObject({ set: { lastStatus: 'error' } });
  });
});

describe('runCeremonyReaper per-row isolation', () => {
  it('regression: a session whose reap throws is counted and reported, the others are still concluded', async () => {
    const db = { select: () => chain([stale('s1'), stale('s2')]) };
    mocks.policy
      .mockRejectedValueOnce(new Error('policy blew up'))
      .mockResolvedValue({ allowUnattendedCeremonies: true });
    mocks.conclude.mockResolvedValue({ status: 'completed' });

    const r = await runCeremonyReaper({} as never, db as never);

    expect(r).toEqual({ due: 2, completed: 1, abandoned: 0, errors: 1 });
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      operation: 'runCeremonyReaper',
      context: { logMessage: 'reap failed session=s1' },
    });
  });
});
