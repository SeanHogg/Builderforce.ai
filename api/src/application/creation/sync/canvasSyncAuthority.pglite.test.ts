/** Access and tombstones for synced canvas records, on real Postgres. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT, canvasSyncDatabase, uuid, type CanvasSyncDatabase } from './__fixtures__/canvasSyncPglite';
import { canvasProjectionScope, reconcileCanvasBoardProjection } from './canvasSyncProjection';

vi.mock('../../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: async () => undefined }));
vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

const OWN = uuid(1);
const SHARED = uuid(2);
const CARD = uuid(3);
const OTHER_CARD = uuid(4);
const EDGE = uuid(5);
const MEDIA = uuid(6);
const FORBIDDEN = ['rejected:canvas_board_forbidden'];

const card = (boardId: string, title = 'x') => ({ boardId, kind: 'note', canvasData: { x: 1 }, content: { title } });
const edge = (boardId: string) => ({ boardId, source: CARD, target: OTHER_CARD });
const media = (boardId: string, name = 'm.png') => ({
  boardId, objectId: CARD, mimeType: 'image/png', bytes: 1, sha256: 'a'.repeat(64), name, status: 'uploaded', storageKey: `k/${name}`,
});

let sync: CanvasSyncDatabase;
beforeAll(async () => { sync = await canvasSyncDatabase(); });
afterAll(() => sync?.close());

/** olive owns SHARED and everything on it; victor owns OWN, and only views SHARED. */
beforeEach(async () => {
  await sync.reset();
  expect(await sync.push('olive', [
    ['canvas-board', SHARED, 'create', { title: 'Shared', mode: 'chat' }],
    ['canvas-object', CARD, 'create', card(SHARED)],
    ['canvas-object', OTHER_CARD, 'create', card(SHARED, 'y')],
    ['canvas-edge', EDGE, 'create', edge(SHARED)],
    ['canvas-media', MEDIA, 'create', media(SHARED)],
  ])).toEqual(Array(5).fill('accepted'));
  expect(await sync.push('victor', [['canvas-board', OWN, 'create', { title: 'Own', mode: 'chat' }]])).toEqual(['accepted']);
  await sync.join('victor', SHARED, 'viewer');
});

const live = async (who = 'olive') => (await sync.pull(who, SHARED)).filter((row) => !row.deleted).map((row) => row.id).sort();
const CHILDREN = [
  ['canvas-object', CARD, card],
  ['canvas-edge', EDGE, edge],
  ['canvas-media', MEDIA, media],
] as const;

describe('the board a change is for', () => {
  it.each(CHILDREN)('a %s delete needs a matching board', async (type, id) => {
    const before = await sync.record(type, id);
    expect(await sync.push('victor', [[type, id, 'delete', { boardId: OWN }, 1]])).toEqual(FORBIDDEN);
    expect(await sync.record(type, id)).toEqual(before);
    expect(await live()).toContain(id);
  });

  it.each(CHILDREN)('a %s delete uses the record\'s board', async (type, id) => {
    expect(await sync.push('victor', [[type, id, 'delete', null, 1]])).toEqual(FORBIDDEN);
    expect(await sync.record(type, id)).toMatchObject({ version: 1, deleted: false, actor: 'olive' });
  });

  it.each(CHILDREN)('a %s update needs a matching board', async (type, id, payload) => {
    const before = await sync.record(type, id);
    expect(await sync.push('victor', [[type, id, 'update', payload(OWN), 1]])).toEqual(FORBIDDEN);
    expect(await sync.record(type, id)).toEqual(before);
    expect(await live()).toContain(id);
  });

  it('an editor of both boards names the record\'s board', async () => {
    await sync.pg.query(`UPDATE memberships SET role = 'editor' WHERE member_ref = 'victor'`);
    expect(await sync.push('victor', [['canvas-media', MEDIA, 'update', media(OWN), 1]])).toEqual(FORBIDDEN);
    expect(await sync.push('victor', [['canvas-media', MEDIA, 'update', media(SHARED, 'v2.png'), 1]])).toEqual(['accepted']);
  });

  it('a record without a board is not changed', async () => {
    await sync.pg.query(`UPDATE sync_records SET payload = '{}' WHERE entity_type = 'canvas-media'`);
    expect(await sync.push('olive', [['canvas-media', MEDIA, 'delete', { boardId: SHARED }, 1]])).toEqual(FORBIDDEN);
  });
});

/** The last change other devices read for a record. */
const lastChange = async (id: string) => (await sync.pg.query<{ record: { deletedAt?: string; payload: unknown } }>(
  `SELECT record FROM sync_changes WHERE client_entity_id = $1 ORDER BY seq DESC LIMIT 1`, [id])).rows[0]!.record;

describe('what a tombstone contains', () => {
  it.each(CHILDREN)('regression: a deleted %s contains its board id', async (type, id, payload) => {
    // The client sends the last payload with a delete; one without is accepted too.
    for (const sent of [payload(SHARED), null]) {
      if (sent === null) await sync.pg.query(`UPDATE sync_records SET deleted_at = NULL, version = 1 WHERE client_entity_id = $1`, [id]);
      expect(await sync.push('olive', [[type, id, 'delete', sent, 1]])).toEqual(['accepted']);
      expect(await sync.record(type, id)).toMatchObject({ version: 2, deleted: true });
      expect((await sync.record(type, id))!.payload).toEqual({ boardId: SHARED });
      expect(await lastChange(id)).toMatchObject({ deletedAt: expect.any(String) });
      expect((await lastChange(id)).payload).toEqual({ boardId: SHARED });
      expect((await sync.pull('olive', SHARED)).find((row) => row.id === id)).toEqual({ entityType: type, id, deleted: true, payload: { boardId: SHARED } });
    }
  });

  it('regression: a card taken off the board by another writer leaves the same tombstone', async () => {
    await sync.pg.query(`DELETE FROM creation_session_objects WHERE id = $1`, [CARD]);
    expect((await sync.pull('olive', SHARED)).find((row) => row.id === CARD))
      .toEqual({ entityType: 'canvas-object', id: CARD, deleted: true, payload: { boardId: SHARED } });
  });

  it('regression: a deleted board and its cards contain no more, whoever deleted it', async () => {
    await sync.pg.query(`UPDATE creation_sessions SET status = 'deleted' WHERE id = $1`, [SHARED]);
    await reconcileCanvasBoardProjection(sync.db, canvasProjectionScope(TENANT), SHARED);
    expect((await sync.record('canvas-board', SHARED))).toMatchObject({ deleted: true });
    expect((await sync.record('canvas-board', SHARED))!.payload).toEqual({ status: 'deleted' });
    expect((await sync.record('canvas-object', CARD))!.payload).toEqual({ boardId: SHARED });
    expect(await sync.push('victor', [['canvas-board', OWN, 'delete', { title: 'Own', mode: 'chat' }, 1]])).toEqual(['accepted']);
    expect((await sync.record('canvas-board', OWN))!.payload).toEqual({ status: 'deleted' });
  });

  it('regression: deletes land beside other changes, and pull serves them as deleted', async () => {
    expect(await sync.push('olive', [
      ['canvas-object', CARD, 'update', card(SHARED, 'edited'), 1],
      ['canvas-edge', EDGE, 'delete', null, 1],
      ['canvas-object', OTHER_CARD, 'delete', null, 1],
    ])).toEqual(['accepted', 'accepted', 'accepted']);
    expect(await live()).toEqual([SHARED, CARD, MEDIA].sort());
    expect((await sync.pull('olive', SHARED)).filter((row) => row.deleted).map((row) => row.id).sort()).toEqual([OTHER_CARD, EDGE].sort());
    expect((await sync.pg.query(`SELECT id FROM creation_session_objects`)).rows).toEqual([{ id: CARD }]);
  });

  it('regression: a deleted chat contains nothing', async () => {
    const chat = { chat: { title: 'Plan' } };
    expect(await sync.push('olive', [['chat', uuid(7), 'create', chat]])).toEqual(['accepted']);
    expect(await sync.push('olive', [['chat', uuid(7), 'delete', null, 1]])).toEqual(['accepted']);
    expect(await sync.record('chat', uuid(7))).toMatchObject({ version: 2, deleted: true });
    expect((await sync.record('chat', uuid(7)))!.payload).toEqual({});
    expect((await sync.pg.query(`SELECT is_archived FROM brain_chats`)).rows).toEqual([{ is_archived: true }]);
  });

  it('acknowledges a second delete without writing the record again', async () => {
    await sync.push('olive', [['canvas-object', CARD, 'delete', null, 1]]);
    const first = await sync.record('canvas-object', CARD);
    await sync.pg.query(`UPDATE memberships SET role = 'editor' WHERE member_ref = 'victor'`);
    expect(await sync.push('victor', [['canvas-object', CARD, 'delete', null, 1]])).toEqual(['accepted']);
    expect(await sync.record('canvas-object', CARD)).toEqual(first);
  });
});

describe('a record that was deleted', () => {
  it.each(CHILDREN)('regression: an undo of a deleted %s is a conflict the person settles', async (type, id, payload) => {
    expect(await sync.push('olive', [[type, id, 'delete', payload(SHARED), 1]])).toEqual(['accepted']);
    const tombstone = await sync.record(type, id);
    // Re-adding a card the server has held is sent as an update over the delete's version.
    expect(await sync.push('olive', [[type, id, 'update', payload(SHARED), 2]])).toEqual(['conflict:entity_deleted']);
    expect(await sync.record(type, id)).toEqual(tombstone);
  });

  it.each(CHILDREN)('regression: creating the same %s again is a conflict', async (type, id, payload) => {
    expect(await sync.push('olive', [[type, id, 'delete', null, 1]])).toEqual(['accepted']);
    const tombstone = await sync.record(type, id);
    expect((await sync.push('olive', [[type, id, 'create', payload(SHARED)]]))[0]).toMatch(/^conflict/);
    expect(await sync.record(type, id)).toEqual(tombstone);
  });
});

describe('adopting a board the server already holds', () => {
  const forgetBoard = () => sync.pg.query(`DELETE FROM sync_records WHERE client_entity_id = $1`, [SHARED])
    .then(() => sync.pg.query(`DELETE FROM sync_entity_mappings WHERE client_entity_id = $1`, [SHARED]));
  const create = (who: string, projectId?: string) =>
    sync.push(who, [['canvas-board', SHARED, 'create', { title: 'Shared', mode: 'chat' }]], projectId ? { projectId } : {});

  it('adopting a board needs an editor', async () => {
    await forgetBoard();
    expect(await create('victor', '41')).toEqual(FORBIDDEN);
    expect(await sync.record('canvas-board', SHARED)).toBeUndefined();
  });

  it('an editor still adopts it', async () => {
    await forgetBoard();
    await sync.pg.query(`UPDATE memberships SET role = 'editor' WHERE member_ref = 'victor'`);
    expect(await create('victor')).toEqual(['accepted']);
    expect(await sync.record('canvas-board', SHARED)).toMatchObject({ version: 1, actor: 'victor' });
  });
});

describe('who may change a record', () => {
  const SAME = [['canvas-board', SHARED, () => ({ title: 'Shared', mode: 'chat' })], ...CHILDREN] as const;

  it.each(SAME)('a viewer\'s %s change is refused (update)', async (type, id, payload) => {
    expect(await sync.push('victor', [[type, id, 'update', payload(SHARED), 1]])).toEqual(FORBIDDEN);
    expect(await sync.record(type, id)).toMatchObject({ version: 1, actor: 'olive' });
  });

  it.each(SAME)('a viewer\'s %s change is refused (create)', async (type, id, payload) => {
    expect(await sync.push('victor', [[type, id, 'create', payload(SHARED)]])).toEqual(FORBIDDEN);
    expect(await sync.record(type, id)).toMatchObject({ version: 1, actor: 'olive' });
  });

  it.each(SAME)('an editor\'s repeated %s change is acknowledged and changes nothing', async (type, id, payload) => {
    await sync.pg.query(`UPDATE memberships SET role = 'editor' WHERE member_ref = 'victor'`);
    const before = await sync.record(type, id);
    expect(await sync.push('victor', [[type, id, 'create', payload(SHARED)]])).toEqual(['accepted']);
    expect(await sync.push('victor', [[type, id, 'update', payload(SHARED), 1]])).toEqual(['accepted']);
    expect(await sync.record(type, id)).toEqual(before);
  });

  describe.each([
    ['a commenter', `UPDATE memberships SET role = 'commenter' WHERE member_ref = 'victor'`, 'rejected:canvas_board_forbidden'],
    ['a removed member', `UPDATE memberships SET state = 'removed' WHERE member_ref = 'victor'`, 'rejected:canvas_board_forbidden'],
    ['somebody who was never on the board', `DELETE FROM memberships WHERE member_ref = 'victor'`, 'rejected:canvas_board_forbidden'],
  ])('%s', (_who, change, answer) => {
    it.each(SAME)('changes no %s', async (type, id, payload) => {
      await sync.pg.query(change);
      const before = await sync.record(type, id);
      expect(await sync.push('victor', [
        [type, id, 'create', payload(SHARED)],
        [type, id, 'update', payload(SHARED), 1],
        [type, id, 'delete', payload(SHARED), 1],
      ])).toEqual([answer, answer, answer]);
      expect(await sync.record(type, id)).toEqual(before);
    });
  });
});

describe('a platform administrator on a board of another workspace', () => {
  const NEW = uuid(9);
  const rowExists = async (id: string) => (await sync.pg.query(`SELECT 1 FROM creation_session_objects WHERE id = $1`, [id])).rows.length === 1;

  beforeEach(async () => {
    await sync.pg.query(`INSERT INTO users (id, email, username, display_name, password_hash, api_key_hash, is_superadmin) VALUES ('sue', 's@example.com', 'sue', 'Sue', 'x', 'x', true)`);
    await sync.join('sue', SHARED, 'editor');
    await sync.pg.exec(`UPDATE creation_sessions SET tenant_id = 8; UPDATE memberships SET tenant_id = 8; UPDATE objects SET tenant_id = 8; DELETE FROM sync_records; DELETE FROM sync_entity_mappings`);
  });

  it('creates, updates and deletes a card there', async () => {
    expect(await sync.push('sue', [['canvas-object', NEW, 'create', card(SHARED, 's')]])).toEqual(['accepted']);
    expect(await sync.push('sue', [['canvas-object', NEW, 'update', card(SHARED, 't'), 1]])).toEqual(['accepted']);
    expect(await rowExists(NEW)).toBe(true);
    expect(await sync.push('sue', [['canvas-object', NEW, 'delete', card(SHARED, 't'), 2]])).toEqual(['accepted']);
    expect(await rowExists(NEW)).toBe(false);
    expect(await sync.record('canvas-object', NEW)).toMatchObject({ version: 3, deleted: true });
  });

  it('needs a seat on the board', async () => {
    await sync.push('sue', [['canvas-object', NEW, 'create', card(SHARED, 's')]]);
    await sync.pg.query(`DELETE FROM memberships WHERE member_ref = 'sue'`);
    expect(await sync.push('sue', [['canvas-object', NEW, 'delete', card(SHARED, 's'), 1]])).toEqual(['dependency_pending:canvas_board_pending']);
    expect(await rowExists(NEW)).toBe(true);
  });
});

describe('a board or a row that is not where the record says', () => {
  it.each(CHILDREN)('a delete of a %s waits while its board does not exist', async (type, id, payload) => {
    await sync.pg.exec(`DELETE FROM creation_session_connections; DELETE FROM creation_session_objects; DELETE FROM creation_sessions; DELETE FROM memberships; DELETE FROM objects`);
    const before = await sync.record(type, id);
    expect(await sync.push('olive', [[type, id, 'delete', payload(SHARED), 1]])).toEqual(['dependency_pending:canvas_board_pending']);
    expect(await sync.record(type, id)).toEqual(before);
  });

  it('a card that is on another board now is left alone', async () => {
    await sync.pg.query(`UPDATE creation_session_objects SET session_id = $1 WHERE id = $2`, [OWN, CARD]);
    expect(await sync.push('olive', [['canvas-object', CARD, 'delete', card(SHARED), 1]])).toEqual(FORBIDDEN);
    expect(await sync.push('victor', [['canvas-object', CARD, 'delete', card(OWN), 1]])).toEqual(FORBIDDEN);
    expect((await sync.pg.query(`SELECT session_id FROM creation_session_objects WHERE id = $1`, [CARD])).rows).toEqual([{ session_id: OWN }]);
    expect(await sync.record('canvas-object', CARD)).toMatchObject({ version: 1, deleted: false });
  });
});
