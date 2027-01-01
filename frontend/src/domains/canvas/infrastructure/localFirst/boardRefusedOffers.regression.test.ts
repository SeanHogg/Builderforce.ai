import { expect, it, vi } from 'vitest';
import type { LocalFirstTransaction, LocalRecord, SyncConflict } from '@builderforce/local-first';
import { refusedWriteOffers, REFUSED_REASON } from './boardConflicts';
import { CANVAS_OBJECT, type ServerBoardSnapshot } from './boardRecords';
import { ACCOUNT, AT, uuid } from './boardTestkit';

const LATER = '2026-11-25T12:00:00.000Z';
const recordOf = (id: string): LocalRecord => ({
  id, entityType: CANVAS_OBJECT, schemaVersion: 1, version: 1, destination: ACCOUNT, occurredAt: AT, updatedAt: AT, payload: { boardId: 'board', content: {} },
});

it('regression: reading the board back asks for the stored conflicts once, however many writes were refused', async () => {
  for (const size of [10, 30, 100]) {
    const refused = Array.from({ length: size }, () => recordOf(uuid()));
    const stored: SyncConflict[] = [];
    const conflicts = vi.fn(async () => stored);
    const putConflict = vi.fn(async (conflict: SyncConflict) => { stored.push(conflict); });
    const snapshot: ServerBoardSnapshot = { id: 'board', title: 'B', revision: 1, graph: { objects: [], connections: [] }, timeline: [], versions: {} };
    const read = async (at: string) => {
      const offer = refusedWriteOffers({ conflicts, putConflict } as unknown as LocalFirstTransaction, snapshot, at);
      for (const record of refused) expect(await offer(record)).toBe(true);
    };
    await read(AT);
    expect(conflicts).toHaveBeenCalledTimes(1);
    expect(putConflict).toHaveBeenCalledTimes(size);
    // Read again, each offer keeps the time it was first made.
    putConflict.mockClear();
    await read(LATER);
    expect(conflicts).toHaveBeenCalledTimes(2);
    expect(new Set(putConflict.mock.calls.map(([{ createdAt }]) => createdAt))).toEqual(new Set([AT]));
    expect(putConflict.mock.calls[0]![0].reason).not.toBe(REFUSED_REASON);
  }
});

it('a board with nothing refused never reads its conflicts', () => {
  const conflicts = vi.fn();
  refusedWriteOffers({ conflicts } as unknown as LocalFirstTransaction, {} as ServerBoardSnapshot, AT);
  expect(conflicts).not.toHaveBeenCalled();
});
