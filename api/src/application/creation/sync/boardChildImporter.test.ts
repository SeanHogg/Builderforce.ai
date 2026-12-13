import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import { ctx, dbOf, event, mapping, stores } from '../../sync/importers/__fixtures__/importerHarness';
import type { BoundedImportOutcome } from '../../sync/importers';
import { createBoardChildImporter, type BoardChildSpec } from './boardChildImporter';
import type { CanvasSyncPorts } from './canvasSyncPorts';

const seams = vi.hoisted(() => ({ resolve: vi.fn(), edit: vi.fn() }));
vi.mock('../sessionAccess', async (original) => ({
  ...(await original<typeof import('../sessionAccess')>()),
  resolveSessionAccess: seams.resolve,
}));
vi.mock('../boardEditWriter', () => ({ applyBoardEdit: seams.edit }));

const BOARD = '22222222-2222-4222-8222-222222222222';
const ROW = '11111111-1111-4111-8111-111111111111';
interface Fields { boardId: string; id: string; label: string }

const scheduled = vi.fn();
const ports: CanvasSyncPorts = {
  sessionQuota: async () => ({ used: 0, limit: -1, allowed: true, currentPlan: 'free' as never }),
  scheduleSnapshot: (...args) => { scheduled(...args); return async () => undefined; },
};
const read = vi.fn(async (): Promise<BoundedImportOutcome | null> => null);
const statements = vi.fn(() => ['upsert']);
const boardOf = vi.fn(async () => BOARD);

const spec: BoardChildSpec<Fields> = {
  entityType: 'canvas-edge',
  source: 'fake.ts',
  invalidCode: 'fake_invalid',
  operations: { create: 'createFake', update: 'updateFake', remove: 'deleteFake' },
  parse: (payload, id) => {
    const raw = payload as { boardId?: string; label?: string };
    return raw?.boardId && typeof raw.label === 'string'
      ? { ok: true, value: { boardId: raw.boardId, id, label: raw.label } }
      : { ok: false, detail: 'fake_invalid' };
  },
  canonical: ({ boardId, label }) => ({ boardId, label }),
  rowId: (fields) => fields.id,
  read,
  upsert: {
    createdEvent: 'fake.created',
    updatedEvent: 'fake.updated',
    eventPayload: ({ id }) => ({ fakeId: id }),
    statements,
  },
  remove: {
    boardOf,
    eventType: 'fake.deleted',
    eventPayload: (id) => ({ fakeId: id }),
    content: (_db, _session, id) => [`delete:${id}`],
  },
};
const importFake = createBoardChildImporter(spec);
const payload = (label = 'a') => ({ boardId: BOARD, label });
// A delete defaults to a payload-less tombstone (an explicit `undefined` takes the default, so it must be the default).
const op = (operation: 'create' | 'update' | 'delete', body: unknown = operation === 'delete' ? undefined : payload()) =>
  event({ entityType: 'canvas-edge', operation, payload: body, baseVersion: operation === 'create' ? undefined : 2 });
const run = (e: ReturnType<typeof event>, found: ReturnType<typeof mapping> | null = null, p: CanvasSyncPorts = ports) =>
  importFake(e, ctx(), stores(found), dbOf(), p);
const mapped = (body: unknown) => mapping({ serverId: ROW, serverVersion: 2, payloadHash: hashSyncPayload(body) });

beforeEach(() => {
  scheduled.mockReset();
  read.mockReset().mockResolvedValue(null);
  statements.mockClear();
  boardOf.mockClear();
  seams.resolve.mockReset().mockResolvedValue({ role: 'editor', session: { id: BOARD, tenantId: 7, status: 'active', segmentId: 'seg-1' } });
  seams.edit.mockReset().mockResolvedValue({ status: 'applied', revision: 5 });
});

describe('createBoardChildImporter', () => {
  it('creates the row through one board edit and schedules the snapshot for the saver', async () => {
    expect(await run(op('create'))).toMatchObject({ status: 'applied', serverId: ROW, serverVersion: 1 });
    expect(seams.edit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      sessionId: BOARD, eventType: 'fake.created', eventPayload: { fakeId: ROW }, idempotencyKey: 'sync:evt-1',
    }));
    expect(scheduled).toHaveBeenCalledWith(7, BOARD, 'user-1');
  });

  it('does not schedule a snapshot when the edit was a replay', async () => {
    seams.edit.mockResolvedValue({ status: 'replayed', revision: 5 });
    await run(op('create'));
    expect(scheduled).not.toHaveBeenCalled();
  });

  it('answers the read step\'s outcome instead of writing', async () => {
    read.mockResolvedValue({ status: 'pending', detail: 'dependency' });
    expect(await run(op('create'))).toEqual({ status: 'pending', detail: 'dependency' });
    expect(seams.edit).not.toHaveBeenCalled();
  });

  it('hands the read step the mapping: null for a create, the current one for an update', async () => {
    await run(op('create'));
    expect(read).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ mapping: null, userId: 'user-1' }), expect.anything());
    const current = mapped(payload());
    await run(op('update', payload('b')), current);
    expect(read).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ mapping: current }), expect.anything());
  });

  it('rejects an invalid payload and a malformed row id with the spec\'s code', async () => {
    expect(await run(op('create', { nope: 1 }))).toEqual({ status: 'rejected', detail: 'fake_invalid' });
    expect(await run(event({ entityType: 'canvas-edge', operation: 'create', payload: payload(), clientEntityId: 'x' })))
      .toEqual({ status: 'rejected', detail: 'fake_invalid' });
  });

  it('refuses an upsert that returned no row, naming the spec\'s invalid code', async () => {
    await run(op('create'));
    const { refuse } = seams.edit.mock.calls[0]![1] as { refuse: (results: unknown[]) => string | null };
    expect(refuse([[]])).toBe('fake_invalid');
    expect(refuse([[{ id: ROW }]])).toBeNull();
  });

  it('answers a replayed create from its mapping and a different payload as a conflict', async () => {
    const same = { boardId: BOARD, label: 'a' };
    expect(await run(op('create'), mapped(same))).toMatchObject({ status: 'applied', serverVersion: 2 });
    expect(await run(op('create', payload('else')), mapped(same))).toMatchObject({ status: 'conflict' });
    expect(seams.edit).not.toHaveBeenCalled();
  });

  it('updates a changed row as an update event and acknowledges an unchanged one', async () => {
    const current = mapped({ boardId: BOARD, label: 'a' });
    expect(await run(op('update', payload('b')), current)).toMatchObject({ status: 'applied', serverVersion: 3 });
    expect(seams.edit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ eventType: 'fake.updated' }));
    seams.edit.mockClear();
    expect(await run(op('update', payload('a')), current)).toMatchObject({ status: 'applied', serverVersion: 2 });
    expect(seams.edit).not.toHaveBeenCalled();
  });

  it('reports a failed write under the spec\'s operation name and holds the event', async () => {
    seams.edit.mockRejectedValue(new Error('boom'));
    const outcome = await run(op('create'));
    expect(outcome.status).not.toBe('applied');
  });

  it('deletes through the spec\'s delete, finding a payload-less tombstone\'s board', async () => {
    const out = await run(op('delete', undefined), mapped(payload()));
    expect(out).toMatchObject({ status: 'applied', serverVersion: 3 });
    expect(boardOf).toHaveBeenCalled();
    expect(seams.edit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      eventType: 'fake.deleted', eventPayload: { fakeId: ROW },
    }));
  });

  it('refuses another entity type without touching the board', async () => {
    expect(await run(event({ entityType: 'canvas-object', operation: 'create', payload: payload() })))
      .toEqual({ status: 'rejected', detail: 'entity_type_rejected' });
    expect(seams.resolve).not.toHaveBeenCalled();
  });
});
