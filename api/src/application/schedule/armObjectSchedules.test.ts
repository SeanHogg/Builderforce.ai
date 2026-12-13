import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const armSessionSchedule = vi.fn();
vi.mock('./armSessionSchedule', () => ({ armSessionSchedule: (...args: unknown[]) => armSessionSchedule(...args) }));
const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...args: unknown[]) => reportCaughtError(...args) }));
const requireSessionRole = vi.fn();
vi.mock('../creation/sessionAccess', () => ({ requireSessionRole: (...args: unknown[]) => requireSessionRole(...args) }));
const tenantHasFeature = vi.fn();
vi.mock('../tenant/featureEntitlements', () => ({ tenantHasFeature: (...args: unknown[]) => tenantHasFeature(...args) }));
const readScheduleOwner = vi.fn();
const claimScheduleOwner = vi.fn();
const writeScheduleState = vi.fn();
vi.mock('./sessionScheduleStore', () => ({
  readScheduleOwner: (...args: unknown[]) => readScheduleOwner(...args),
  claimScheduleOwner: (...args: unknown[]) => claimScheduleOwner(...args),
  writeScheduleState: (...args: unknown[]) => writeScheduleState(...args),
}));

const { armObjectSchedulesFor, armAfterSyncedSnapshot } = await import('./armObjectSchedules');

const on = { id: 'o1', content: { schedule: { enabled: true, everyMinutes: 15 } } };
const off = { id: 'o1', content: { title: 'x' } };
const db = {} as Db;
const env = {} as Env;
const target = { tenantId: 7, sessionId: 's1' };
type BoardObjects = Array<{ id: string; content?: unknown }>;
const save = (saverUserId: string | null, before: BoardObjects = [off], after: BoardObjects = [on], coalescedSaverIds?: string[]) =>
  armObjectSchedulesFor(db, env, { sessionId: 's1', tenantId: 7, saverUserId, coalescedSaverIds, before, after });

beforeEach(() => {
  for (const mock of [armSessionSchedule, reportCaughtError, requireSessionRole, tenantHasFeature, readScheduleOwner, claimScheduleOwner, writeScheduleState]) mock.mockReset();
  armSessionSchedule.mockResolvedValue({ armed: true, nextRunAt: null });
  requireSessionRole.mockResolvedValue({ role: 'runner' });
  tenantHasFeature.mockResolvedValue(true);
  readScheduleOwner.mockResolvedValue('owner-1');
});

describe('armObjectSchedulesFor — who may arm the session alarm', () => {
  it('regression: the schedule owner (a runner on a paid plan) saving an object schedule arms the alarm — and approves nothing', async () => {
    await save('owner-1');
    expect(requireSessionRole).toHaveBeenCalledWith(db, 's1', 7, 'owner-1', 'runner', env);
    expect(writeScheduleState).not.toHaveBeenCalled();
    expect(armSessionSchedule).toHaveBeenCalledWith(env, 's1');
    expect(claimScheduleOwner).not.toHaveBeenCalled();
  });
  it('regression: a runner with no owner on the session claims it by compare-and-set and arms, without approving anything', async () => {
    readScheduleOwner.mockResolvedValue(null);
    claimScheduleOwner.mockResolvedValue('runner-2');
    await save('runner-2');
    expect(claimScheduleOwner).toHaveBeenCalledWith(db, target, 'runner-2');
    expect(writeScheduleState).not.toHaveBeenCalled();
    expect(armSessionSchedule).toHaveBeenCalledWith(env, 's1');
  });
  it('regression: losing the ownership race means no arm and no approval for the loser', async () => {
    readScheduleOwner.mockResolvedValue(null);
    claimScheduleOwner.mockResolvedValue('winner-9');
    await save('runner-2');
    expect(armSessionSchedule).not.toHaveBeenCalled();
    expect(writeScheduleState).not.toHaveBeenCalled();
  });
  it('regression: an editor who is not the owner does not arm the owner\'s alarm and approves nothing', async () => {
    await save('editor-3');
    expect(armSessionSchedule).not.toHaveBeenCalled();
    expect(writeScheduleState).not.toHaveBeenCalled();
  });
  it('regression: a viewer (below runner) does not arm and cannot become the owner', async () => {
    requireSessionRole.mockResolvedValue(null);
    readScheduleOwner.mockResolvedValue(null);
    await save('viewer-4');
    expect(armSessionSchedule).not.toHaveBeenCalled();
    expect(claimScheduleOwner).not.toHaveBeenCalled();
  });
  it('a saver whose plan has no scheduled runs does not arm', async () => {
    tenantHasFeature.mockResolvedValue(false);
    await save('owner-1');
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
  it('a write with no person behind it (an agent tool, an API key) arms nothing', async () => {
    await save(null);
    expect(requireSessionRole).not.toHaveBeenCalled();
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
  it('a save that changed no schedule never touches the alarm or the checks', async () => {
    await save('owner-1', [on], [on]);
    await save('owner-1', [off], [off]);
    expect(requireSessionRole).not.toHaveBeenCalled();
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
  it('reports an alarm that could not arm instead of failing the save', async () => {
    armSessionSchedule.mockRejectedValue(new Error('do down'));
    await expect(save('owner-1')).resolves.toBeUndefined();
    expect(reportCaughtError).toHaveBeenCalledOnce();
  });
});

describe('armObjectSchedulesFor — a board save never approves', () => {
  it('regression: an owner\'s coalesced board save approves nothing; the editor\'s card stays pending_approval', async () => {
    const editorsCard = { id: 'o2', content: { schedule: { enabled: true, everyMinutes: 30 } } };
    await save('editor-3', [off], [on, editorsCard], ['owner-1']);
    expect(armSessionSchedule).toHaveBeenCalledTimes(1);
    expect(writeScheduleState).not.toHaveBeenCalled();
  });
  it('regression: the owner\'s own new card is not approved by saving the board either', async () => {
    await save('owner-1');
    expect(writeScheduleState).not.toHaveBeenCalled();
  });
});

describe('armObjectSchedulesFor — coalesced savers', () => {
  it('regression: when several saves were coalesced into one snapshot, the owner among them is the approver', async () => {
    await save('editor-3', [off], [on], ['owner-1']);
    expect(armSessionSchedule).toHaveBeenCalledTimes(1);
    expect(requireSessionRole).toHaveBeenCalledWith(db, 's1', 7, 'owner-1', 'runner', env);
  });
  it('regression: with no owner, the first coalesced saver who qualifies claims it, even if the first author cannot', async () => {
    readScheduleOwner.mockResolvedValue(null);
    claimScheduleOwner.mockResolvedValue('runner-2');
    requireSessionRole.mockImplementation(async (_db, _s, _t, userId: string) => (userId === 'viewer-4' ? null : { role: 'runner' }));
    await save('viewer-4', [off], [on], ['runner-2']);
    expect(claimScheduleOwner).toHaveBeenCalledWith(db, target, 'runner-2');
    expect(armSessionSchedule).toHaveBeenCalledTimes(1);
  });
  it('an owner who is not among the coalesced savers is not armed on', async () => {
    await save('editor-3', [off], [on], ['editor-5']);
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
});

describe('armAfterSyncedSnapshot', () => {
  const sync = (objects: typeof on[], previous: () => Promise<typeof on[]>) =>
    armAfterSyncedSnapshot(db, env, { sessionId: 's1', tenantId: 7, saverUserId: 'owner-1', objects, previous });
  it('regression: a synced chunk on a board with no object schedule never reads the previous snapshot', async () => {
    const previous = vi.fn(async () => [on]);
    await sync([off as never], previous);
    expect(previous).not.toHaveBeenCalled();
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
  it('a synced chunk with a schedule compares against the previous snapshot: new arms, unchanged does not', async () => {
    await sync([on], async () => [off as never]);
    expect(armSessionSchedule).toHaveBeenCalledTimes(1);
    await sync([on], async () => [on]);
    expect(armSessionSchedule).toHaveBeenCalledTimes(1);
  });
  it('regression: a synced object schedule from a non-owner is stored but does not arm the owner\'s alarm', async () => {
    await armAfterSyncedSnapshot(db, env, { sessionId: 's1', tenantId: 7, saverUserId: 'someone-else', objects: [on], previous: async () => [] });
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
});
