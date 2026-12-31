/**
 * The ids a device derives (`stableEntityId`, a version 8 UUID) are canvas ids like any other: every importer takes
 * them as the row's own id, as its board and as the rows it names, and a malformed id is still refused.
 */
import { canvasTimelineRecordId, stableEntityId } from '@builderforce/local-first';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ctx, dbOf, event, stores } from '../../sync/importers/__fixtures__/importerHarness';
import type { SyncImporter } from '../../sync/importers/defineSyncImporter';
import { validCreationGraph } from '../creationGraphWriter';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import { canvasRowId } from './canvasSyncPayload';
import { importSyncedCanvasBoard } from './importSyncedCanvasBoard';
import { importSyncedCanvasEdge } from './importSyncedCanvasEdge';
import { importSyncedCanvasMedia } from './importSyncedCanvasMedia';
import { importSyncedCanvasObject } from './importSyncedCanvasObject';
import { importSyncedCanvasTimeline } from './importSyncedCanvasTimeline';

const seams = vi.hoisted(() => ({ resolve: vi.fn(), onBoard: vi.fn() }));
vi.mock('../sessionAccess', async (original) => ({
  ...(await original<typeof import('../sessionAccess')>()),
  resolveSessionAccess: seams.resolve,
}));
vi.mock('../boardEditWriter', () => ({ applyBoardEdit: async () => ({ status: 'applied', revision: 5 }) }));
vi.mock('../resourceAccess', () => ({ validateResourceAccess: async () => null }));
vi.mock('../timelineWriter', () => ({ appendTimelineMessage: async () => ({ message: { id: 31 }, inserted: true }) }));
vi.mock('../../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: async () => undefined }));
vi.mock('./canvasGraphReads', () => ({
  objectsOnBoard: seams.onBoard,
  boardOfObject: async () => BOARD,
  boardOfConnection: async () => BOARD,
  countBoardObjects: async () => 0,
  countBoardConnections: async () => 0,
  displayNameOf: async () => 'Ann',
}));

const BOARD = stableEntityId('canvas-legacy:board');
const [CARD, OTHER, EDGE, MEDIA] = ['card', 'other', 'edge', 'media'].map((name) => stableEntityId(`canvas-legacy:${name}`)) as [string, string, string, string];
/** One hex digit short, a digit that is not hex, no hyphens, and text around a whole id. */
const MALFORMED = [CARD.slice(1), `g${CARD.slice(1)}`, CARD.replaceAll('-', ''), ` ${CARD}`, `${CARD}\n`, 'local-1'];

const ports: CanvasSyncPorts = {
  sessionQuota: async () => ({ used: 0, limit: -1, allowed: true, currentPlan: 'free' as never }),
  scheduleSnapshot: () => async () => undefined,
};
const context = () => ctx({ auth: { tenantId: 7, userId: 'user-1', role: 'member', segmentId: 'seg-1' } });
const PAYLOADS = {
  'canvas-object': { boardId: BOARD, kind: 'note', canvasData: { x: 1, y: 2 }, content: { title: 'Hi' } },
  'canvas-edge': { boardId: BOARD, source: CARD, target: OTHER, kind: 'reference' },
  'canvas-timeline': { boardId: BOARD, clientMessageId: 'm-1', role: 'user', body: 'hello' },
  'canvas-media': {
    boardId: BOARD, objectId: CARD, mimeType: 'image/png', bytes: 3, sha256: 'a'.repeat(64), name: 'p.png',
    status: 'uploaded', storageKey: '7/private/media/p.png',
  },
} as const;
type Child = keyof typeof PAYLOADS;
const IMPORTERS: Record<Child, SyncImporter<[CanvasSyncPorts]>> = {
  'canvas-object': importSyncedCanvasObject,
  'canvas-edge': importSyncedCanvasEdge,
  'canvas-timeline': importSyncedCanvasTimeline,
  'canvas-media': importSyncedCanvasMedia,
};
const create = (entityType: Child, clientEntityId: string, extra: Record<string, unknown> = {}) =>
  IMPORTERS[entityType](event({ entityType, operation: 'create', clientEntityId, payload: { ...PAYLOADS[entityType], ...extra } }), context(), stores(), dbOf(), ports);
const createBoard = (clientEntityId: string) =>
  importSyncedCanvasBoard(event({ entityType: 'canvas-board', operation: 'create', clientEntityId, payload: { title: 'Board' } }), context(), stores(), dbOf(), ports);

beforeEach(() => {
  seams.resolve.mockReset().mockResolvedValue({ role: 'editor', session: { id: BOARD, tenantId: 7, status: 'active', segmentId: 'seg-1' } });
  seams.onBoard.mockReset().mockResolvedValue(new Set());
});

describe('a derived canvas id', () => {
  it('regression: is the id of a board', async () => {
    seams.resolve.mockResolvedValue(null);
    expect(await createBoard(BOARD)).toMatchObject({ status: 'applied', serverId: BOARD });
  });

  it('regression: is the id of an object, on a board that has one', async () => {
    expect(await create('canvas-object', CARD)).toMatchObject({ status: 'applied', serverId: CARD });
  });

  it('regression: is the id of a connection, and of the cards it joins', async () => {
    seams.onBoard.mockResolvedValue(new Set([CARD, OTHER]));
    expect(await create('canvas-edge', EDGE)).toMatchObject({ status: 'applied', serverId: EDGE });
  });

  it('regression: is the id of a transcript message', async () => {
    expect(await create('canvas-timeline', canvasTimelineRecordId(BOARD, 'm-1'))).toMatchObject({ status: 'applied', serverId: '31' });
  });

  it('regression: is the id of media, and of the card it was added for', async () => {
    expect(await create('canvas-media', MEDIA)).toMatchObject({ status: 'applied', serverId: MEDIA, payload: { boardId: BOARD, objectId: CARD } });
  });

  it('regression: is taken by the whole-graph validator the board routes use', () => {
    const card = (id: string) => ({ id, kind: 'note', canvasData: {}, content: {} });
    const edge = (id: string) => ({ id, sourceObjectId: CARD, targetObjectId: OTHER, kind: 'reference' });
    expect(validCreationGraph([card(CARD), card(OTHER)], [edge(EDGE)])).toBeNull();
    expect(validCreationGraph([card('local-1')], [])).toBe('Invalid object id: local-1');
    expect(validCreationGraph([card(CARD), card(OTHER)], [edge('e-1')])).toBe('Invalid connection id: e-1');
  });

  it('is spelled in lower case, as the column compares it', () => {
    expect(canvasRowId(CARD.toUpperCase())).toBe(CARD);
  });
});

describe('a malformed canvas id is refused', () => {
  it.each(MALFORMED)('%j', async (id) => {
    expect(canvasRowId(id)).toBeNull();
    seams.onBoard.mockResolvedValue(new Set([CARD, OTHER]));
    expect(await createBoard(id)).toEqual({ status: 'rejected', detail: 'canvas_board_id_invalid' });
    expect(await create('canvas-object', id)).toEqual({ status: 'rejected', detail: 'canvas_object_invalid' });
    expect(await create('canvas-edge', id)).toEqual({ status: 'rejected', detail: 'canvas_edge_invalid' });
    expect(await create('canvas-edge', EDGE, { source: id })).toEqual({ status: 'rejected', detail: 'canvas_edge_invalid' });
    expect(await create('canvas-timeline', id)).toEqual({ status: 'rejected', detail: 'canvas_timeline_invalid' });
    expect(await create('canvas-media', id)).toEqual({ status: 'rejected', detail: 'canvas_media_invalid' });
    expect(await create('canvas-media', MEDIA, { boardId: id })).toEqual({ status: 'rejected', detail: 'canvas_media_invalid' });
  });
});
