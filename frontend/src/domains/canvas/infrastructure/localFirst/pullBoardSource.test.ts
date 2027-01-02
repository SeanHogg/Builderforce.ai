/** The pull reconcile source: board-scoped pulls, cursor paging, the foreign-board guard, and `board_not_readable`. */
import type { LocalRecord, SyncPullInput, SyncPullResult, SyncTransport } from '@builderforce/local-first';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/creationSessionCollaborationApi', () => ({
  creationSessionCollaborationApi: { get },
}));

import { BOARD_NOT_READABLE, PULL_BOARD_PAGE_LIMIT, createPullBoardSource, pullBoardSnapshots } from './pullBoardSource';

const DEST = { kind: 'bound', tenantId: '7' } as const;
const AT = '2026-11-30T10:00:00.000Z';
const board = (n: number) => `b${String(n).padStart(7, '0')}-0000-4000-8000-000000000000`;

const record = (entityType: LocalRecord['entityType'], id: string, payload: unknown): LocalRecord => ({
  id, entityType, schemaVersion: 1, version: 1, destination: DEST, occurredAt: AT, updatedAt: AT, payload,
});

/** A transport that answers each pull with the next queued page and records the request. */
function transportOf(pages: SyncPullResult[]): SyncTransport & { pulls: SyncPullInput[] } {
  const pulls: SyncPullInput[] = [];
  return {
    pulls,
    push: () => Promise.reject(new Error('unused')),
    pull: async (input) => {
      pulls.push(input);
      return pages.shift() ?? { records: [] };
    },
  };
}

beforeEach(() => { get.mockReset(); });

describe('pullBoardSnapshots', () => {
  it('makes exactly ONE pull request for N boards', async () => {
    const ids = Array.from({ length: 20 }, (_, n) => board(n));
    const transport = transportOf([{ records: ids.map((id) => record('canvas-board', id, { title: id })) }]);
    const snapshots = await pullBoardSnapshots({ transport, destination: DEST }, ids);
    expect(transport.pulls).toHaveLength(1);
    expect(transport.pulls[0]).toEqual({ destination: DEST, limit: PULL_BOARD_PAGE_LIMIT, boardIds: ids });
    expect(snapshots.map((s) => s.id).sort()).toEqual([...ids].sort());
  });

  it('follows the cursor while pages are full', async () => {
    const id = board(1);
    const full = Array.from({ length: PULL_BOARD_PAGE_LIMIT }, (_, n) => record('canvas-object', `o-${n}`, { boardId: id, kind: 'sticky' }));
    const transport = transportOf([
      { records: full, cursor: 'c1' },
      { records: [record('canvas-board', id, { title: 'Big', canvasRevision: 3 })] },
    ]);
    const [snapshot] = await pullBoardSnapshots({ transport, destination: DEST }, [id]);
    expect(transport.pulls.map((p) => p.cursor)).toEqual([undefined, 'c1']);
    expect(snapshot!.graph.objects).toHaveLength(PULL_BOARD_PAGE_LIMIT);
    expect(snapshot!.revision).toBe(3);
  });

  it('drops records of boards it did not ask for, and stops on a short page (an API that ignores boardIds)', async () => {
    const [mine, other] = [board(1), board(2)];
    const transport = transportOf([{
      records: [
        record('canvas-board', mine, { title: 'Mine' }),
        record('canvas-board', other, { title: 'Not asked for' }),
        record('canvas-object', 'o-other', { boardId: other, kind: 'sticky' }),
        record('chat', 'c-1', { title: 'not canvas' }),
      ],
      // An old API's last snapshot page hands over a delta cursor: it must not be followed forever.
      cursor: 'delta-cursor',
    }]);
    const snapshots = await pullBoardSnapshots({ transport, destination: DEST }, [mine]);
    expect(snapshots.map((s) => s.id)).toEqual([mine]);
    expect(transport.pulls).toHaveLength(1);
  });

  it('asks nothing for no boards, and fails loudly on a resnapshot answer', async () => {
    const transport = transportOf([{ records: [], resnapshotRequired: true }]);
    expect(await pullBoardSnapshots({ transport, destination: DEST }, [])).toEqual([]);
    expect(transport.pulls).toHaveLength(0);
    await expect(pullBoardSnapshots({ transport, destination: DEST }, [board(1)])).rejects.toThrow('board_pull_resnapshot_required');
  });
});

describe('createPullBoardSource', () => {
  it('reads the board, hands over the snapshot, and fetches session facts only when asked', async () => {
    const id = board(1);
    const transport = transportOf([{ records: [record('canvas-board', id, { title: 'T', canvasRevision: 5 })] }]);
    const onSnapshot = vi.fn(async () => undefined);
    const snapshot = await createPullBoardSource({ transport, destination: DEST, onSnapshot }).read(id);
    expect(snapshot).toMatchObject({ id, title: 'T', revision: 5 });
    expect(onSnapshot).toHaveBeenCalledWith(snapshot);
    expect(get).not.toHaveBeenCalled();
  });

  it('reports the session detail when onDetail is set', async () => {
    const id = board(1);
    const detail = { session: { id }, role: 'editor', members: [] };
    get.mockResolvedValue(detail);
    const onDetail = vi.fn();
    const transport = transportOf([{ records: [record('canvas-board', id, { title: 'T' })] }]);
    await createPullBoardSource({ transport, destination: DEST, onDetail }).read(id);
    expect(get).toHaveBeenCalledWith(id);
    expect(onDetail).toHaveBeenCalledWith(detail, new Set());
  });

  it('throws board_not_readable when the pull does not carry the board (revoked, deleted, never shared)', async () => {
    const onDetail = vi.fn();
    get.mockResolvedValue({ session: {}, role: 'viewer', members: [] });
    const transport = transportOf([{ records: [] }]);
    await expect(createPullBoardSource({ transport, destination: DEST, onDetail }).read(board(1))).rejects.toThrow(BOARD_NOT_READABLE);
    expect(onDetail).not.toHaveBeenCalled();
  });

  it('regression: a board that was merged into another session says which one, and only when the answer names it', async () => {
    const onMerged = vi.fn();
    const source = () => createPullBoardSource({ transport: transportOf([{ records: [] }]), destination: DEST, onDetail: vi.fn(), onMerged });
    get.mockRejectedValueOnce(Object.assign(new Error('gone'), { code: 'session_merged', details: { mergedInto: board(2) } }));
    await expect(source().read(board(1))).rejects.toThrow(BOARD_NOT_READABLE);
    expect(onMerged).toHaveBeenCalledWith(board(2));
    get.mockRejectedValueOnce(new Error('gone'));
    await expect(source().read(board(1))).rejects.toThrow(BOARD_NOT_READABLE);
    expect(onMerged).toHaveBeenCalledTimes(1);
  });
});
