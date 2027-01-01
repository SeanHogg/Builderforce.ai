import { beforeEach, describe, expect, it, vi } from 'vitest';
import { declareRoomSupport } from '@builderforce/creation-canvas-contract';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import { ctx, dbOf, event, mapping, stores } from '../../sync/importers/__fixtures__/importerHarness';
import { ROOM_KEPT_CODE } from '../storedRoomGuard';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import { importSyncedCanvasObject } from './importSyncedCanvasObject';

/** A device that reads rooms only up to version 2 pushes an edit of a version 3 room. */
const BOARD = '22222222-2222-4222-8222-222222222222';
const CARD = '11111111-1111-4111-8111-111111111111';
const building = { schemaVersion: 3, layout: 'custom', levels: [{ id: 'up' }], furniture: [] };
const flat = { schemaVersion: 2, layout: 'custom', furniture: [] };

const seams = vi.hoisted(() => ({ edit: vi.fn(), content: vi.fn(), upsert: vi.fn() }));
vi.mock('../sessionAccess', async (original) => ({
  ...(await original<typeof import('../sessionAccess')>()),
  resolveSessionAccess: async () => ({ role: 'editor', session: { id: BOARD, tenantId: 7, status: 'active', segmentId: 'seg-1' } }),
}));
vi.mock('../boardEditWriter', () => ({ applyBoardEdit: seams.edit }));
vi.mock('../creationGraphWriter', async (original) => ({
  ...(await original<typeof import('../creationGraphWriter')>()),
  objectUpsertStatement: seams.upsert,
}));
vi.mock('../resourceAccess', () => ({ validateResourceAccess: async () => null }));
vi.mock('./syncedObjectLock', () => ({ refuseHeldObject: async () => null }));
vi.mock('./canvasGraphReads', () => ({
  objectsOnBoard: async () => new Set([CARD]), boardOfObject: async () => BOARD, countBoardObjects: async () => 1,
  storedObjectContent: seams.content,
}));

const ports = { scheduleSnapshot: () => async () => undefined } as unknown as CanvasSyncPorts;
const stored = { boardId: BOARD, kind: 'room', canvasData: { x: 1 }, content: { title: 'HQ', roomDesign: building } };
const sent = { ...stored, canvasData: { x: 5 }, content: { title: 'Renamed', roomDesign: flat } };
const push = (payload: unknown) => importSyncedCanvasObject(
  event({ entityType: 'canvas-object', operation: 'update', payload, baseVersion: 2 }),
  ctx(), stores(mapping({ serverId: CARD, payloadHash: hashSyncPayload(stored), payload: stored })), dbOf(), ports,
);

beforeEach(() => {
  seams.upsert.mockReset();
  seams.content.mockReset().mockResolvedValue(stored.content);
  seams.edit.mockReset().mockImplementation(async (_tx, edit: { content(db: unknown, now: Date): unknown[] }) => {
    edit.content({}, new Date());
    return { status: 'applied', revision: 5 };
  });
});

describe('a synced edit of a version 3 room', () => {
  it('regression: an old device keeps the stored room, its other edits apply, and the receipt says so', async () => {
    const outcome = await push(sent);
    const content = { title: 'Renamed', roomDesign: building };
    // The record other devices (and this one) pull holds what was stored, not what was sent.
    expect(outcome).toMatchObject({ status: 'applied', detail: ROOM_KEPT_CODE, serverVersion: 3, payload: { canvasData: { x: 5 }, content } });
    expect(seams.upsert.mock.calls[0]![2]).toMatchObject({ canvasData: { x: 5 }, content });
  });

  it('regression: a device that declares version 3 may lower the room, and the declaration is not in the record', async () => {
    const outcome = await push(declareRoomSupport(sent));
    expect(outcome).toMatchObject({ status: 'applied', payload: { content: sent.content } });
    expect(outcome).not.toHaveProperty('detail');
    expect((outcome as { payload: object }).payload).not.toHaveProperty('roomSchema');
  });
});
