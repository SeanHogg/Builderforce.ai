import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import { ctx, dbOf, event, mapping } from '../../sync/importers/__fixtures__/importerHarness';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import {
  commitBoardEntityEdit,
  deleteBoardChild,
  gateMappedRow,
  gateMutation,
  replayExistingCreate,
} from './syncedImportShared';

const seams = vi.hoisted(() => ({ resolve: vi.fn(), edit: vi.fn() }));
vi.mock('../sessionAccess', async (original) => ({
  ...(await original<typeof import('../sessionAccess')>()),
  resolveSessionAccess: seams.resolve,
}));
vi.mock('../boardEditWriter', () => ({ applyBoardEdit: seams.edit }));

const BOARD = '22222222-2222-4222-8222-222222222222';
const ROW = '11111111-1111-4111-8111-111111111111';
const scheduled = vi.fn();
const ports: CanvasSyncPorts = {
  sessionQuota: async () => ({ used: 0, limit: -1, allowed: true, currentPlan: 'free' as never }),
  scheduleSnapshot: (...args) => { scheduled(...args); return async () => undefined; },
};
const board = (status = 'active') => ({ role: 'editor', session: { id: BOARD, tenantId: 7, status, segmentId: 'seg-1' } });

beforeEach(() => {
  scheduled.mockReset();
  seams.resolve.mockReset().mockResolvedValue(board());
  seams.edit.mockReset().mockResolvedValue({ status: 'applied', revision: 5 });
});

describe('replayExistingCreate', () => {
  const stored = { a: 1 };
  it('is null when nothing is mapped yet', () => {
    expect(replayExistingCreate(ctx(), null, stored)).toBeNull();
  });
  it('acknowledges the same payload, conflicts on a different one, refuses another destination', () => {
    const same = mapping({ serverId: ROW, payloadHash: hashSyncPayload(stored) });
    expect(replayExistingCreate(ctx(), same, stored)).toMatchObject({ status: 'applied', serverId: ROW });
    expect(replayExistingCreate(ctx(), same, { a: 2 })).toMatchObject({ status: 'conflict' });
    expect(replayExistingCreate(ctx(), mapping({ serverId: ROW, destinationKey: 'elsewhere' }), stored))
      .toEqual({ status: 'rejected', detail: 'destination_mismatch' });
  });
});

describe('gateMutation / gateMappedRow', () => {
  const upd = event({ entityType: 'canvas-edge', operation: 'update', payload: {}, baseVersion: 2 });
  it('refuses an unmapped entity', () => {
    expect(gateMutation(upd, ctx(), null)).toEqual({ kind: 'outcome', outcome: { status: 'rejected', detail: 'entity_not_imported' } });
  });
  it('yields the mapping and its row id', () => {
    const m = mapping({ serverId: ROW, serverVersion: 2 });
    expect(gateMutation(upd, ctx(), m)).toEqual({ kind: 'target', current: m });
    expect(gateMappedRow(upd, ctx(), m)).toEqual({ kind: 'target', current: m, id: ROW });
  });
  it('rejects a mapped server id that is not a canvas row id', () => {
    expect(gateMappedRow(upd, ctx(), mapping({ serverId: 'not-a-uuid', serverVersion: 2 })))
      .toEqual({ kind: 'outcome', outcome: { status: 'rejected', detail: 'server_id_invalid' } });
  });
});

describe('commitBoardEntityEdit', () => {
  const run = (schedule: CanvasSyncPorts | null) => commitBoardEntityEdit(
    dbOf(), ctx(), event({ entityType: 'canvas-edge', operation: 'create', payload: {} }), { id: BOARD, tenantId: 7 },
    { eventType: 'x.created', eventPayload: {}, content: () => [] },
    { serverId: ROW, stored: { a: 1 }, mapping: null }, { source: 's.ts', operation: 'op' }, schedule,
  );

  it('fills in author, board and idempotency key, and schedules the snapshot for the saver', async () => {
    const c = ctx();
    const out = await commitBoardEntityEdit(
      dbOf(), c, event({ entityType: 'canvas-edge', operation: 'create', payload: {} }), { id: BOARD, tenantId: 7 },
      { eventType: 'x.created', eventPayload: {}, content: () => [] },
      { serverId: ROW, stored: { a: 1 }, mapping: null }, { source: 's.ts', operation: 'op' }, ports,
    );
    expect(out).toMatchObject({ status: 'applied', serverId: ROW, serverVersion: 1 });
    expect(seams.edit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      sessionId: BOARD, tenantId: 7, authorUserId: c.auth.userId, idempotencyKey: 'sync:evt-1', eventType: 'x.created',
    }));
    expect(scheduled).toHaveBeenCalledWith(7, BOARD, c.auth.userId);
  });

  it('does not schedule without ports, or when the edit was a replay', async () => {
    await run(null);
    seams.edit.mockResolvedValue({ status: 'replayed', revision: 5 });
    await run(ports);
    expect(scheduled).not.toHaveBeenCalled();
  });

  it('holds a write that throws', async () => {
    seams.edit.mockRejectedValue(new Error('boom'));
    expect(await run(ports)).toEqual({ status: 'rejected', detail: 'canvas_write_failed' });
  });
});

describe('deleteBoardChild', () => {
  const boardOf = vi.fn();
  const spec = {
    invalidCode: 'canvas_x_invalid',
    failure: { source: 's.ts', operation: 'deleteX' },
    boardOf,
    eventType: 'x.deleted',
    eventPayload: (id: string) => ({ xId: id }),
    content: () => [],
  };
  const del = (payload?: unknown) => deleteBoardChild(
    event({ entityType: 'canvas-edge', operation: 'delete', baseVersion: 2, payload }), ctx(), dbOf(),
    mapping({ serverId: ROW, serverVersion: 2 }), ports, spec,
  );
  beforeEach(() => boardOf.mockReset().mockResolvedValue(BOARD));

  it('uses the board the tombstone names, applies the delete and schedules the snapshot', async () => {
    expect(await del({ boardId: BOARD })).toMatchObject({ status: 'applied', serverId: ROW, serverVersion: 3 });
    expect(boardOf).not.toHaveBeenCalled();
    expect(seams.edit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ eventType: 'x.deleted', eventPayload: { xId: ROW } }));
    expect(scheduled).toHaveBeenCalledTimes(1);
  });

  it('looks the board up when the tombstone has no payload, and acknowledges a row that is gone', async () => {
    await del();
    expect(boardOf).toHaveBeenCalledWith(expect.anything(), expect.anything(), ROW);
    boardOf.mockResolvedValue(null);
    seams.edit.mockClear();
    expect(await del()).toMatchObject({ status: 'applied', serverVersion: 3 });
    expect(seams.edit).not.toHaveBeenCalled();
  });

  it('acknowledges a delete on an already-deleted board without writing', async () => {
    seams.resolve.mockResolvedValue(board('deleted'));
    expect(await del({ boardId: BOARD })).toMatchObject({ status: 'applied', serverVersion: 3 });
    expect(seams.edit).not.toHaveBeenCalled();
  });
});
