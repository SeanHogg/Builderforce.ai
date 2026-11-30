/**
 * WC-G009 — the BOARD-SCOPED pull (`boardIds`): validation, the readable-board gate taken from
 * the authenticated user and tenant, the on-demand projection that runs before the read, and
 * keyset paging over the Canvas records of the named boards only.
 */

import { describe, expect, it } from 'vitest';
import { decodeSyncCursor } from '../../domain/sync/cursorCodec';
import type { EntityDestination, LocalEntityType } from '../../domain/sync/syncProtocol';
import { createMemorySyncStores } from './__fixtures__/memorySyncStores';
import { handleSyncPull } from './handleSyncPull';
import { MAX_PULL_BOARD_IDS } from './syncEnvelope';
import { normalisedKeyOf } from './syncDestination';
import type { SyncMutationImporter, SyncNamedImporters } from './syncPorts';

const NOW = new Date('2026-11-30T10:00:00.000Z');
const AUTH = { tenantId: 7, userId: 'user-7', role: 'developer' };
const DEST: EntityDestination = { kind: 'bound', tenantId: '7' };
const OWN = 'b0000001-0000-4000-8000-000000000000';
const SHARED = 'b0000002-0000-4000-8000-000000000000';
const REVOKED = 'b0000003-0000-4000-8000-000000000000';
const OBJECT = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;

const refuse: SyncMutationImporter = async () => ({ status: 'rejected', detail: 'unused' });
const IMPORTERS: SyncNamedImporters = {
  importSyncedTicket: refuse,
  importSyncedProject: refuse,
  importSyncedChat: refuse,
  importSyncedMessage: refuse,
  importSyncedUsage: refuse,
  importSyncedChatTicketLink: refuse,
  importMirrorRecord: refuse,
};

function harness(readable: readonly string[] = [OWN, SHARED]) {
  const order: string[] = [];
  const projected: Array<{ tenantId: number; boardIds: readonly string[] }> = [];
  const stores = createMemorySyncStores({
    importers: IMPORTERS,
    now: () => NOW,
    readableBoards: { [AUTH.userId]: readable },
    projectCanvasBoards: async (tenantId, boardIds) => {
      order.push('project');
      projected.push({ tenantId, boardIds });
    },
  });
  const read = stores.canvasBoardRecordsAfter.bind(stores);
  stores.canvasBoardRecordsAfter = async (...args) => {
    order.push('read');
    return read(...args);
  };
  const key = normalisedKeyOf(DEST, AUTH)!;
  const put = (entityType: LocalEntityType, clientEntityId: string, payload: unknown, tenantId = 7) => {
    (stores.state().records as unknown[]).push({
      tenantId, entityType, clientEntityId, serverId: clientEntityId, schemaVersion: 1, version: 1, destinationKey: key,
      occurredAt: NOW, updatedAt: NOW, deletedAt: null, payload, provenance: {},
    });
  };
  const pull = (body: Record<string, unknown>) => handleSyncPull({ destination: DEST, ...body }, { auth: AUTH, now: NOW, stores });
  return { stores, order, projected, put, pull };
}

const ids = (response: Awaited<ReturnType<ReturnType<typeof harness>['pull']>>) => (response.ok ? response.result.records.map((r) => r.id) : []);

describe('handleSyncPull — board-scoped', () => {
  it('refuses boardIds that are not board UUIDs, not an array, or more than 50 with 400', async () => {
    const h = harness();
    expect(await h.pull({ boardIds: ['nope'] })).toMatchObject({ ok: false, status: 400, code: 'invalid_board_ids' });
    expect(await h.pull({ boardIds: OWN })).toMatchObject({ ok: false, status: 400, code: 'invalid_board_ids' });
    const many = Array.from({ length: MAX_PULL_BOARD_IDS + 1 }, (_, n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`);
    expect(await h.pull({ boardIds: many })).toMatchObject({ ok: false, status: 400, code: 'invalid_board_ids' });
    expect(h.projected).toEqual([]);
  });

  it('serves the named boards only — own and shared — and excludes a board the caller may not read', async () => {
    const h = harness();
    h.put('canvas-board', OWN, { title: 'Own', mode: 'chat', canvasRevision: 2 });
    h.put('canvas-object', OBJECT(1), { boardId: OWN, kind: 'note' });
    h.put('canvas-board', SHARED, { title: 'Shared', mode: 'chat', canvasRevision: 1 });
    h.put('canvas-board', REVOKED, { title: 'Not mine', mode: 'chat' });
    h.put('canvas-object', OBJECT(2), { boardId: REVOKED, kind: 'note' });
    h.put('chat', OBJECT(3), { title: 'not a board record' });

    const response = await h.pull({ boardIds: [OWN, SHARED, REVOKED] });
    expect(ids(response).sort()).toEqual([OWN, SHARED, OBJECT(1)].sort());
    // The projection ran for the READABLE boards only, in the authenticated tenant.
    expect(h.projected).toEqual([{ tenantId: 7, boardIds: [OWN, SHARED] }]);
    expect(response.ok && response.result.cursor).toBeUndefined();
  });

  it('returns nothing, and projects nothing, when access was revoked', async () => {
    const h = harness([]);
    h.put('canvas-board', REVOKED, { title: 'Gone', mode: 'chat' });
    const response = await h.pull({ boardIds: [REVOKED] });
    expect(response).toMatchObject({ ok: true, result: { records: [] } });
    expect(h.projected).toEqual([]);
  });

  it('never reads another tenant\'s records, whatever the body names', async () => {
    const h = harness();
    h.put('canvas-board', OWN, { title: 'Other tenant' }, 8);
    expect(await h.pull({ destination: { kind: 'bound', tenantId: '8' }, boardIds: [OWN] })).toMatchObject({ ok: false });
    expect(ids(await h.pull({ boardIds: [OWN] }))).toEqual([]);
  });

  it('projects before it reads', async () => {
    const h = harness();
    await h.pull({ boardIds: [OWN] });
    expect(h.order).toEqual(['project', 'read']);
  });

  it('pages with the limit and a cursor, projecting only on the first page', async () => {
    const h = harness();
    h.put('canvas-board', OWN, { title: 'Own', mode: 'chat' });
    for (const n of [1, 2, 3, 4]) h.put('canvas-object', OBJECT(n), { boardId: OWN, kind: 'note' });

    const first = await h.pull({ boardIds: [OWN], limit: 2 });
    const cursor = first.ok ? first.result.cursor : undefined;
    expect(decodeSyncCursor(cursor)).toMatchObject({ kind: 'snapshot' });
    const second = await h.pull({ boardIds: [OWN], limit: 2, cursor });
    const third = await h.pull({ boardIds: [OWN], limit: 2, cursor: second.ok ? second.result.cursor : undefined });
    expect([...ids(first), ...ids(second), ...ids(third)].sort()).toEqual([OWN, OBJECT(1), OBJECT(2), OBJECT(3), OBJECT(4)].sort());
    expect(third.ok && third.result.cursor).toBeUndefined();
    expect(h.projected).toHaveLength(1);
  });

  it('answers a delta cursor on a board-scoped pull with a resnapshot', async () => {
    const h = harness();
    const delta = await h.pull({});
    const cursor = delta.ok ? delta.result.cursor : undefined;
    expect(await h.pull({ boardIds: [OWN], cursor })).toMatchObject({ ok: true, result: { resnapshotRequired: true } });
  });
});
