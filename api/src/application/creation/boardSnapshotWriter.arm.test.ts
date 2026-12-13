import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { BoardSaver } from './boardSnapshotWriter';
import type { GraphObjectInput } from './creationGraphWriter';

// Mocked across module boundaries (what `armAfterSyncedSnapshot` calls), so the REAL arming path runs under the scheduler.
const armSessionSchedule = vi.hoisted(() => vi.fn());
vi.mock('../schedule/armSessionSchedule', () => ({ armSessionSchedule: (...args: unknown[]) => armSessionSchedule(...args) }));
const requireSessionRole = vi.hoisted(() => vi.fn());
vi.mock('./sessionAccess', () => ({ requireSessionRole: (...args: unknown[]) => requireSessionRole(...args) }));
const tenantHasFeature = vi.hoisted(() => vi.fn());
vi.mock('../tenant/featureEntitlements', () => ({ tenantHasFeature: (...args: unknown[]) => tenantHasFeature(...args) }));
const readScheduleOwner = vi.hoisted(() => vi.fn());
vi.mock('../schedule/sessionScheduleStore', () => ({
  readScheduleOwner: (...args: unknown[]) => readScheduleOwner(...args),
  claimScheduleOwner: vi.fn(),
  writeScheduleState: vi.fn(),
}));
const reportCaughtError = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));

const { boardSnapshotScheduler } = await import('./boardSnapshotWriter');
const { armAfterSyncedSnapshot } = await import('../schedule/armObjectSchedules');

const SESSION = '22222222-2222-4222-8222-222222222222';
const board = [{ revision: 6, viewport: { x: 0, y: 0, zoom: 1 } }];
const row = (content: unknown) => ({ id: 'o1', kind: 'note', resourceType: null, resourceId: null, resourceRevision: null, canvasData: {}, content });
const afterWrite = (db: ReturnType<typeof fakeDb>) => (sessionId: string, objects: GraphObjectInput[], saver?: BoardSaver) =>
  armAfterSyncedSnapshot(db as unknown as Db, {} as never, { sessionId, tenantId: saver?.tenantId ?? 7, saverUserId: saver?.userId ?? null, objects, previous: async () => [] });

beforeEach(() => {
  for (const mock of [armSessionSchedule, requireSessionRole, tenantHasFeature, readScheduleOwner, reportCaughtError]) mock.mockReset();
  armSessionSchedule.mockResolvedValue({ armed: true, nextRunAt: null });
  requireSessionRole.mockResolvedValue({ role: 'runner' });
  tenantHasFeature.mockResolvedValue(true);
  readScheduleOwner.mockResolvedValue('u1');
});

describe('the sync path\'s post-commit snapshot arms object schedules', () => {
  it('regression: a synced canvas object with a schedule arms the session alarm — for the person who synced it', async () => {
    const db = fakeDb([board, [row({ title: 'Digest', schedule: { enabled: true, everyMinutes: 15 } })], [], [], []]);
    const schedule = boardSnapshotScheduler(db as unknown as Db, afterWrite(db));
    await schedule(7, SESSION, 'u1')();
    expect(requireSessionRole).toHaveBeenCalledWith(expect.anything(), SESSION, 7, 'u1', 'runner', {});
    expect(armSessionSchedule).toHaveBeenCalledWith({}, SESSION);
  });

  it('regression: the scheduler hands afterWrite the committed objects and the saver', async () => {
    const db = fakeDb([board, [row({ title: 'Plain' })], [], [], []]);
    const spy = vi.fn(async () => undefined);
    await boardSnapshotScheduler(db as unknown as Db, spy)(7, SESSION, 'u1')();
    expect(spy).toHaveBeenCalledWith(SESSION, [expect.objectContaining({ id: 'o1' })], { tenantId: 7, userId: 'u1', alsoUserIds: [] });
  });

  it('regression: a saver that joins while afterWrite runs is carried to the next write\'s arming', async () => {
    const db = fakeDb([board, [row({ title: 'Plain' })], [], [], [], board, [row({ title: 'Plain' })], [], [], []]);
    const seen: Array<{ userId?: string; alsoUserIds?: readonly string[] }> = [];
    let schedule!: ReturnType<typeof boardSnapshotScheduler>;
    let joined = false;
    schedule = boardSnapshotScheduler(db as unknown as Db, async (_sessionId, _objects, saver) => {
      seen.push({ userId: saver?.userId, alsoUserIds: saver?.alsoUserIds });
      if (!joined) { joined = true; await schedule(7, SESSION, 'late')(); }
    });
    await schedule(7, SESSION, 'u1')();
    expect(seen[0]).toEqual({ userId: 'u1', alsoUserIds: [] });
    await schedule(7, SESSION, 'u2')();
    expect(seen[1]?.userId).toBe('late');
    expect(seen[1]?.alsoUserIds).toEqual(['u2']);
  });

  it('regression: a saver of a write that failed is still a candidate for the next write', async () => {
    const db = fakeDb([new Error('db down'), board, [row({ title: 'Plain' })], [], [], []]);
    const seen: Array<{ userId?: string; alsoUserIds?: readonly string[] }> = [];
    const schedule = boardSnapshotScheduler(db as unknown as Db, async (_sessionId, _objects, saver) => {
      seen.push({ userId: saver?.userId, alsoUserIds: saver?.alsoUserIds });
    });
    await schedule(7, SESSION, 'u1')();
    expect(seen).toEqual([]);
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    await schedule(7, SESSION, 'u2')();
    expect([seen[0]?.userId, ...(seen[0]?.alsoUserIds ?? [])].sort()).toEqual(['u1', 'u2']);
  });

  it('a synced board with no object schedule never reaches the policy', async () => {
    const db = fakeDb([board, [row({ title: 'Plain' })], [], [], []]);
    const real = afterWrite(db);
    const spy = vi.fn(real);
    const schedule = boardSnapshotScheduler(db as unknown as Db, spy);
    await schedule(7, SESSION, 'u1')();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(readScheduleOwner).not.toHaveBeenCalled();
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
});
