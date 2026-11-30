import { describe, expect, it, vi } from 'vitest';
import { RECENT_BOARD_SEED_LIMIT, seedRecentBoards } from './seedRecentBoards';

const boards = (count: number) => Array.from({ length: count }, (_, n) => ({ id: `board-${n}` }));
/** A batched read that returns every board it is asked for. */
const readAll = () => vi.fn(async (ids: string[]) => ids.map((id) => ({ id })));

describe('seedRecentBoards', () => {
  it('skips boards the device already holds', async () => {
    const read = readAll();
    const seed = vi.fn(async (_board: { id: string }) => undefined);
    const result = await seedRecentBoards({
      list: async () => boards(3), heldIds: async () => new Set(['board-1']), read, seed, report: vi.fn(),
    });
    expect(read).toHaveBeenCalledWith(['board-0', 'board-2']);
    expect(seed.mock.calls.map(([board]) => board.id)).toEqual(['board-0', 'board-2']);
    expect(result).toEqual({ seeded: 2, failed: 0 });
  });

  it('reads every missing board in ONE batched read, at most the approved limit', async () => {
    const read = readAll();
    const seed = vi.fn(async () => undefined);
    await seedRecentBoards({ list: async () => boards(50), heldIds: async () => new Set(), read, seed, report: vi.fn() });
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]![0]).toHaveLength(RECENT_BOARD_SEED_LIMIT);
    expect(seed).toHaveBeenCalledTimes(RECENT_BOARD_SEED_LIMIT);
    expect(RECENT_BOARD_SEED_LIMIT).toBe(20);
  });

  it('counts and reports a failed write, and a board the read did not return, without aborting the others', async () => {
    const report = vi.fn();
    const boom = new Error('quota');
    const read = vi.fn(async () => [{ id: 'board-0' }, { id: 'board-1' }]);
    const seed = vi.fn(async (board: { id: string }) => { if (board.id === 'board-1') throw boom; });
    const result = await seedRecentBoards({ list: async () => boards(3), heldIds: async () => new Set(), read, seed, report });
    expect(seed).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ seeded: 1, failed: 2 });
    expect(report).toHaveBeenCalledWith('seedRecentBoards:board-1', boom);
    expect(report).toHaveBeenCalledWith('seedRecentBoards:board-2', expect.objectContaining({ message: 'board_not_readable' }));
  });

  it('reports a failed read once and counts every board as failed', async () => {
    const report = vi.fn();
    const offline = new TypeError('Failed to fetch');
    const seed = vi.fn();
    const result = await seedRecentBoards({ list: async () => boards(2), heldIds: async () => new Set(), read: async () => { throw offline; }, seed, report });
    expect(result).toEqual({ seeded: 0, failed: 2 });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('seedRecentBoards:read', offline);
    expect(seed).not.toHaveBeenCalled();
  });

  it('reads and seeds nothing when every recent board is held', async () => {
    const read = readAll();
    const seed = vi.fn();
    expect(await seedRecentBoards({ list: async () => boards(2), heldIds: async () => new Set(['board-0', 'board-1']), read, seed, report: vi.fn() }))
      .toEqual({ seeded: 0, failed: 0 });
    expect(read).not.toHaveBeenCalled();
    expect(seed).not.toHaveBeenCalled();
  });
});
