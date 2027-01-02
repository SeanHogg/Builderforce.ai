/** regression: whoever writes a board, the World's lists are read again when what stands on it is not what they tell, and not otherwise. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listChanged = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => undefined));
vi.mock('./worldSessionsVersion', () => ({ worldSessionsChanged: listChanged }));
vi.mock('./boardHistoryCap', () => ({ pruneBoardHistory: async () => undefined }));
vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: async () => undefined }));
vi.mock('../schedule/armObjectSchedules', () => ({ armObjectSchedulesFor: async () => undefined, armAfterSyncedSnapshot: async () => undefined }));
vi.mock('../seams/webhookService', () => ({ emitWebhookEvent: async () => undefined }));
vi.mock('../../infrastructure/relay/broadcastRoom', () => ({ broadcastRoom: async () => undefined, creationSessionRoomName: () => 'room' }));
const sync = vi.hoisted(() => ({ importers: vi.fn() }));
vi.mock('../sync/importers/namedSyncImporters', () => ({ namedSyncImporters: sync.importers }));
// The importers are bound for each transaction: here at once.
vi.mock('../../infrastructure/repositories/SyncRepository', () => ({ createSyncRepository: (db: unknown, bind: (tx: unknown) => unknown) => { bind(db); return {}; } }));

import { tableDb } from '../../../test/tableDb';
import { rewriteBoardGraph } from '../canvas/rewriteBoardGraph';
import { commitPublicBoardGraph } from '../publicApi/publicCanvasBoardService';
import type { CanvasSyncPorts } from './sync/canvasSyncPorts';
import { syncStoresFor } from '../sync/syncStoresFor';
import { buildPreview, type GraphObjectInput } from './creationGraphWriter';

const SESSION = '22222222-2222-4222-8222-222222222222';
const env = {} as never;
const note = (title: string, x: number): GraphObjectInput => ({ id: 'a', kind: 'note', content: { title }, canvasData: { x, y: 0, w: 300, h: 200 } });
const BEFORE = note('Plan', 0);
const preview = JSON.parse(JSON.stringify(buildPreview([BEFORE])));
const dbWith = (object: GraphObjectInput) => Object.assign(
  tableDb({ creation_sessions: [{ id: SESSION, revision: 3, viewport: null, preview }], creation_session_objects: [object] }).db as object, { batch: async () => [] },
) as never;

/** Each leaves `after` on a board that had `BEFORE` until now. */
const WRITERS: Array<[string, (after: GraphObjectInput) => Promise<unknown>]> = [
  ['a rewrite by the server', (after) => rewriteBoardGraph(dbWith(BEFORE), env, {
    sessionId: SESSION, tenantId: 7, actor: { type: 'agent', ref: 'minutes', userId: null }, eventType: 'canvas.project_placed', operation: 'test',
    edit: () => ({ graph: { objects: [after], connections: [] }, result: 1 }),
  })],
  ['the public API', (after) => commitPublicBoardGraph(
    dbWith(BEFORE), env, () => undefined, { id: SESSION, tenantId: 7, segmentId: null, canvasRevision: 3, viewport: null, preview } as never,
    { keyId: 'k1', tenantId: 7 }, [after], [], { type: 'canvas.item.updated' as never, objectId: 'a', data: {} }, null,
  )],
  ['a device that syncs', async (after) => {
    syncStoresFor(dbWith(after), env);
    const canvas = sync.importers.mock.lastCall!.find((port: unknown) => typeof port === 'object' && port !== null && 'scheduleSnapshot' in port) as CanvasSyncPorts;
    await canvas.scheduleSnapshot(7, SESSION)();
  }],
];

beforeEach(() => { listChanged.mockClear(); });

describe.each(WRITERS)('%s', (_writer, write) => {
  it('has the lists read again after an object is moved', async () => {
    await write(note('Plan', 500));
    expect(listChanged.mock.calls.map(([, tenantId]) => tenantId)).toEqual([7]);
  });

  it('leaves them after words are changed', async () => {
    await write(note('Another plan', 0));
    expect(listChanged).not.toHaveBeenCalled();
  });
});
