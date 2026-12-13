import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const armSessionSchedule = vi.hoisted(() => vi.fn(async () => ({ armed: true, nextRunAt: null })));
vi.mock('../schedule/armSessionSchedule', () => ({ armSessionSchedule }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const { boardSnapshotScheduler } = await import('./boardSnapshotWriter');
const { armAfterBoardSave } = await import('../schedule/armObjectSchedules');

const SESSION = '22222222-2222-4222-8222-222222222222';
const board = [{ revision: 6, viewport: { x: 0, y: 0, zoom: 1 } }];
const row = (content: unknown) => ({ id: 'o1', kind: 'note', resourceType: null, resourceId: null, resourceRevision: null, canvasData: {}, content });

describe('the sync path\'s post-commit snapshot arms object schedules', () => {
  it('regression: a synced canvas object with a schedule arms the session alarm', async () => {
    const db = fakeDb([board, [row({ title: 'Digest', schedule: { enabled: true, everyMinutes: 15 } })], [], [], []]);
    const schedule = boardSnapshotScheduler(db as unknown as Db, (sessionId, objects) => armAfterBoardSave({} as Env, sessionId, [], objects));
    await schedule(7, SESSION)();
    expect(armSessionSchedule).toHaveBeenCalledWith({}, SESSION);
  });

  it('a synced board with no object schedule never touches the alarm', async () => {
    armSessionSchedule.mockClear();
    const db = fakeDb([board, [row({ title: 'Plain' })], [], [], []]);
    const schedule = boardSnapshotScheduler(db as unknown as Db, (sessionId, objects) => armAfterBoardSave({} as Env, sessionId, [], objects));
    await schedule(7, SESSION)();
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
});
