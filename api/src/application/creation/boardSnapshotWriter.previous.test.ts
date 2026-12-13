import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const { previousBoardObjects } = await import('./boardSnapshotWriter');
const { objectSchedulesNeedArming } = await import('../schedule/objectSchedules');

const SESSION = '22222222-2222-4222-8222-222222222222';
const scheduled = { id: 'o1', content: { title: 'Digest', schedule: { enabled: true, everyMinutes: 15 } } };

describe('previousBoardObjects — the sync chunk\'s "before"', () => {
  it('reads the objects of the second-newest snapshot (the newest is the one this chunk wrote)', async () => {
    const db = fakeDb([[{ graph: { objects: [{ id: 'o1', content: {} }] } }, { graph: { objects: [scheduled, { nope: true }] } }]]);
    const previous = await previousBoardObjects(db as unknown as Db, SESSION);
    expect(previous).toEqual([scheduled]);
  });
  it('is empty when the board has only one snapshot', async () => {
    const db = fakeDb([[{ graph: { objects: [scheduled] } }]]);
    expect(await previousBoardObjects(db as unknown as Db, SESSION)).toEqual([]);
  });
  it('regression: a chunk that left an object\'s schedule unchanged costs no arming', async () => {
    const db = fakeDb([[{ graph: { objects: [scheduled] } }, { graph: { objects: [scheduled] } }]]);
    const previous = await previousBoardObjects(db as unknown as Db, SESSION);
    expect(objectSchedulesNeedArming(previous, [scheduled])).toBe(false);
    expect(objectSchedulesNeedArming([], [scheduled])).toBe(true);
  });
});
