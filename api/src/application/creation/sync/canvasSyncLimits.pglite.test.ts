/** Object locks, the storage cap, transcript order and statement counts for a device push, on real Postgres. */
import { storeSetFor } from '../../../infrastructure/repositories/SyncRepository';
import type { Tx } from '../../../infrastructure/database/connection';
import { refuseHeldObject } from './syncedObjectLock';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasTimelineRecordId } from '@builderforce/local-first';
import { storageCapReachedError } from '../../../domain/tenant/planLimitError';
import { canvasSyncDatabase, uuid, type CanvasSyncDatabase, type Change } from './__fixtures__/canvasSyncPglite';

const storage = vi.hoisted(() => ({ assert: vi.fn(async (..._args: unknown[]) => undefined) }));
vi.mock('../../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: storage.assert }));
vi.setConfig({ hookTimeout: 300_000, testTimeout: 120_000 });

const BOARD = uuid(1);
const CARD = uuid(2);
const card = (title = 'x', x = 1) => ({ boardId: BOARD, kind: 'note', canvasData: { x }, content: { title, tone: 'calm' } });

let sync: CanvasSyncDatabase;
beforeAll(async () => { sync = await canvasSyncDatabase(); });
afterAll(() => sync?.close());

beforeEach(async () => {
  storage.assert.mockReset().mockResolvedValue(undefined);
  await sync.reset();
  expect(await sync.push('olive', [
    ['canvas-board', BOARD, 'create', { title: 'Board', mode: 'chat' }],
    ['canvas-object', CARD, 'create', card()],
  ])).toEqual(['accepted', 'accepted']);
  await sync.join('eddie', BOARD, 'editor');
});

/** A dropped picture's manifest as the web client sends it: it names the board and no object. */
const picture = {
  boardId: BOARD, mimeType: 'image/png', bytes: 1, sha256: 'a'.repeat(64), name: 'logo.png', status: 'uploaded', storageKey: '7/private/media/logo.png',
};

it('regression: a picture dropped on a board reaches the next device: its manifest, then the card that shows it', async () => {
  const content = { title: 'Logo', url: 'https://api.example/api/brain/uploads/7/private/media/logo.png', storageKey: picture.storageKey };
  expect(await sync.push('olive', [
    ['canvas-media', uuid(23), 'create', picture],
    ['canvas-object', uuid(24), 'create', { boardId: BOARD, kind: 'image', canvasData: { x: 1 }, content }],
  ])).toEqual(['accepted', 'accepted']);
  const pulled = await sync.pull('eddie', BOARD);
  expect(pulled.find((row) => row.id === uuid(24))?.payload).toMatchObject({ kind: 'image', content });
  expect((await sync.record('canvas-media', uuid(23)))?.payload).toEqual({ ...picture, objectId: null });
});

describe('an object somebody else is editing', () => {
  const lock = (who: string, seconds: number) => sync.pg.query(
    `UPDATE creation_session_objects SET locked_by = $1, lock_expires_at = $2 WHERE id = $3`,
    [who, new Date(Date.now() + seconds * 1_000).toISOString(), CARD]);
  const LOCKED = ['rejected:canvas_object_locked'];

  it('respects an object lock', async () => {
    await lock('olive', 60);
    expect(await sync.push('eddie', [['canvas-object', CARD, 'update', card('mine'), 1]])).toEqual(LOCKED);
    expect(await sync.push('eddie', [['canvas-object', CARD, 'delete', null, 1]])).toEqual(LOCKED);
    expect(await sync.record('canvas-object', CARD)).toMatchObject({ version: 1, deleted: false });
  });

  it('can still be moved, as the board route allows: a lock guards the content', async () => {
    await lock('olive', 60);
    expect(await sync.push('eddie', [['canvas-object', CARD, 'update', card('x', 50), 1]])).toEqual(['accepted']);
  });

  it('is open to the person holding the lock, and to everybody once the lease has passed', async () => {
    await lock('eddie', 60);
    expect(await sync.push('eddie', [['canvas-object', CARD, 'update', card('mine'), 1]])).toEqual(['accepted']);
    await lock('olive', -1);
    expect(await sync.push('eddie', [['canvas-object', CARD, 'delete', null, 2]])).toEqual(['accepted']);
  });
});

describe('regression: a connection of an object somebody else is editing', () => {
  const OTHER = uuid(3);
  const EDGE = uuid(4);
  const edge = (label: string | null = null) => ({ boardId: BOARD, source: OTHER, target: CARD, data: { label } });
  const lock = (who: string, seconds: number) => sync.pg.query(
    `UPDATE creation_session_objects SET locked_by = $1, lock_expires_at = $2 WHERE id = $3`,
    [who, new Date(Date.now() + seconds * 1_000).toISOString(), CARD]);
  const LOCKED = ['rejected:canvas_object_locked'];
  beforeEach(async () => {
    expect(await sync.push('olive', [['canvas-object', OTHER, 'create', card('other')]])).toEqual(['accepted']);
  });

  it('is not added, changed or removed by anybody else', async () => {
    await lock('olive', 60);
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'create', edge()]])).toEqual(LOCKED);
    expect(await sync.push('olive', [['canvas-edge', EDGE, 'create', edge()]])).toEqual(['accepted']);
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'update', edge('reads'), 1]])).toEqual(LOCKED);
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'delete', null, 1]])).toEqual(LOCKED);
    expect(await sync.record('canvas-edge', EDGE)).toMatchObject({ version: 1, deleted: false });
  });

  it('is not moved off that object by a change that names two others', async () => {
    const THIRD = uuid(5);
    expect(await sync.push('olive', [['canvas-object', THIRD, 'create', card('third')], ['canvas-edge', EDGE, 'create', edge()]])).toEqual(['accepted', 'accepted']);
    await lock('olive', 60);
    const away = { boardId: BOARD, source: OTHER, target: THIRD };
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'update', away, 1]])).toEqual(LOCKED);
    // Also where the board has the connection and the device does not know it does.
    await sync.pg.exec(`DELETE FROM sync_entity_mappings WHERE entity_type = 'canvas-edge'; DELETE FROM sync_records WHERE entity_type = 'canvas-edge'`);
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'create', away]])).toEqual(LOCKED);
    await lock('olive', -1);
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'create', away]])).toEqual(['accepted']);
  });

  it('is open to the person holding the lease, and to everybody once it has passed', async () => {
    await lock('eddie', 60);
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'create', edge()]])).toEqual(['accepted']);
    await lock('olive', -1);
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'update', edge('reads'), 1]])).toEqual(['accepted']);
    expect(await sync.push('eddie', [['canvas-edge', EDGE, 'delete', null, 2]])).toEqual(['accepted']);
  });
});

describe('a workspace at its storage cap', () => {
  const message = (id: string, extra: Record<string, unknown> = {}) => ({ boardId: BOARD, clientMessageId: id, role: 'user', body: id, ...extra });
  const count = async (table: string) => (await sync.pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;
  const atCap = () => storage.assert.mockImplementation(async (...args: unknown[]) => {
    if (!(args[2] as { exempt?: string } | undefined)?.exempt) throw storageCapReachedError({ usedBytes: 5, capBytes: 5, plan: 'free' });
  });

  it('the storage cap applies to synced creates', async () => {
    atCap();
    expect(await sync.push('olive', [
      ['canvas-board', uuid(20), 'create', { title: 'More', mode: 'chat' }],
      ['canvas-timeline', canvasTimelineRecordId(BOARD, 'm-1'), 'create', message('m-1')],
      ['canvas-object', uuid(22), 'create', card('more')],
    ])).toEqual(Array(3).fill('rejected:storage_cap_reached'));
    expect(await count('creation_sessions')).toBe(1);
    expect(await count('creation_session_timeline')).toBe(0);
  });

  it('regression: the storage cap applies to a synced media manifest', async () => {
    atCap();
    expect(await sync.push('olive', [['canvas-media', uuid(23), 'create', picture]])).toEqual(['rejected:storage_cap_reached']);
    expect(await sync.record('canvas-media', uuid(23))).toBeUndefined();
  });

  it('can still delete, to make room', async () => {
    atCap();
    expect(await sync.push('olive', [
      ['canvas-object', CARD, 'delete', null, 1],
      ['canvas-board', BOARD, 'delete', null, 1],
    ])).toEqual(['accepted', 'accepted']);
  });

  it('a held message is not replaced', async () => {
    await sync.push('olive', [['canvas-timeline', canvasTimelineRecordId(BOARD, 'm-1'), 'create', message('m-1')]]);
    await sync.pg.exec(`DELETE FROM sync_records WHERE entity_type = 'canvas-timeline'; DELETE FROM sync_entity_mappings WHERE entity_type = 'canvas-timeline'`);
    atCap();
    expect(await sync.push('olive', [['canvas-timeline', canvasTimelineRecordId(BOARD, 'm-1'), 'create', message('m-1', { body: 'other' })]])).toEqual(['rejected:canvas_timeline_immutable']);
  });

  it('acknowledges a message it already holds', async () => {
    await sync.push('olive', [['canvas-timeline', canvasTimelineRecordId(BOARD, 'm-1'), 'create', message('m-1')]]);
    await sync.pg.query(`DELETE FROM sync_records WHERE entity_type = 'canvas-timeline'`);
    await sync.pg.query(`DELETE FROM sync_entity_mappings WHERE entity_type = 'canvas-timeline'`);
    atCap();
    expect(await sync.push('olive', [['canvas-timeline', canvasTimelineRecordId(BOARD, 'm-1'), 'create', message('m-1')]])).toEqual(['accepted']);
  });
});

describe('when a synced transcript message says it was written', () => {
  /** The record id the client gives message `n`. */
  const recordId = (n: number) => canvasTimelineRecordId(BOARD, `m-${n}`);
  const line = (n: number, createdAt: string, extra: Record<string, unknown> = {}): Change => ['canvas-timeline', recordId(n), 'create', {
    boardId: BOARD, clientMessageId: `m-${n}`, role: 'user', body: `line ${n}`, createdAt, ...extra,
  }];
  const say = (n: number, who: string, createdAt: string) => sync.push(who, [line(n, createdAt)], { occurredAt: createdAt });
  const times = async () => (await sync.pg.query<{ at: string }>(
    `SELECT to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS at FROM creation_session_timeline ORDER BY id`)).rows.map((row) => row.at);

  it('keeps the times of messages written offline, in order', async () => {
    await say(1, 'olive', '2026-03-01T10:00:00.000Z');
    await say(2, 'olive', '2026-03-01T10:05:00.000Z');
    expect(await times()).toEqual(['2026-03-01T10:00:00.000', '2026-03-01T10:05:00.000']);
  });

  it('regression: messages keep board order', async () => {
    await say(1, 'olive', '2026-03-01T10:00:00.000Z');
    await say(2, 'eddie', '2020-01-01T00:00:00.000Z');
    expect(await times()).toEqual(['2026-03-01T10:00:00.000', '2026-03-01T10:00:00.001']);
    // Other devices pull the time that was stored.
    expect((await sync.record('canvas-timeline', recordId(2)))!.payload).toMatchObject({ createdAt: '2026-03-01T10:00:00.001Z' });
  });

  /** The lines a device that pulls the board shows: sorted by their ISO time, ties in the order they arrive. */
  const shown = async () => (await sync.pull('eddie', BOARD))
    .filter((row) => row.entityType === 'canvas-timeline')
    .map((row) => row.payload as { body: string; createdAt: string })
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
    .map((row) => row.body);

  it('regression: messages written offline keep their order behind a later one', async () => {
    await say(9, 'eddie', '2026-03-01T11:00:00.000Z');
    // Sent against the order of their record ids, so a tie would show.
    const sent = [6, 7, 8].sort((a, b) => (recordId(a) < recordId(b) ? 1 : -1));
    expect(await sync.push('olive', sent.map((n, i) => line(n, `2026-03-01T10:0${i}:00.000Z`)))).toEqual(Array(3).fill('accepted'));
    expect(await shown()).toEqual(['line 9', ...sent.map((n) => `line ${n}`)]);
  });

  it('regression: the order holds behind a message stored with microseconds', async () => {
    await say(9, 'eddie', '2026-03-01T11:00:00.000Z');
    await sync.pg.query(`UPDATE creation_session_timeline SET created_at = '2026-03-01 11:00:00.123999'`);
    await sync.pg.query(`DELETE FROM sync_records WHERE entity_type = 'canvas-timeline'`);
    const sent = [7, 8].sort((a, b) => (recordId(a) < recordId(b) ? 1 : -1));
    await sync.push('olive', [line(sent[0]!, '2026-03-01T10:00:00.000Z'), line(sent[1]!, '2026-03-01T11:00:00.124Z')]);
    expect(await shown()).toEqual(['line 9', ...sent.map((n) => `line ${n}`)]);
  });

  it.each([['body', { body: 'other' }], ['role', { role: 'assistant' }]])('a held message keeps its %s', async (_what, extra) => {
    await say(1, 'olive', '2026-03-01T10:00:00.000Z');
    const activity = () => sync.pg.query(`SELECT last_activity_at FROM creation_sessions`).then(({ rows }) => rows);
    const before = await activity();
    await sync.pg.exec(`DELETE FROM sync_records WHERE entity_type = 'canvas-timeline'; DELETE FROM sync_entity_mappings WHERE entity_type = 'canvas-timeline'`);
    expect(await sync.push('eddie', [line(1, '2026-03-01T10:01:00.000Z', extra)])).toEqual(['rejected:canvas_timeline_immutable']);
    expect(await sync.record('canvas-timeline', recordId(1))).toBeUndefined();
    expect((await sync.pg.query(`SELECT body, message_role FROM creation_session_timeline`)).rows).toEqual([{ body: 'line 1', message_role: 'user' }]);
    expect(await activity()).toEqual(before);
  });

  it('regression: one message has one record', async () => {
    await say(1, 'olive', '2026-03-01T10:00:00.000Z');
    const [type, , operation, payload] = line(1, '2026-03-01T10:00:00.000Z');
    expect(await sync.push('eddie', [[type, uuid(77), operation, payload]])).toEqual(['rejected:canvas_timeline_invalid']);
    expect(await sync.record('canvas-timeline', uuid(77))).toBeUndefined();
  });

  it('a message the board already had reaches other devices once', async () => {
    await sync.pg.query(`INSERT INTO creation_session_timeline (session_id, client_message_id, message_role, body, created_at) VALUES ($1, 'm-1', 'user', 'line 1', '2026-03-01 10:00:00')`, [BOARD]);
    expect(await say(1, 'olive', '2026-03-01T10:00:00.000Z')).toEqual(['accepted']);
    expect(await shown()).toEqual(['line 1']);
  });

  it('acknowledges the same message pushed again', async () => {
    await say(1, 'olive', '2026-03-01T10:00:00.000Z');
    expect(await say(1, 'olive', '2026-03-01T10:00:00.000Z')).toEqual(['accepted']);
    expect(await times()).toHaveLength(1);
  });
});

describe('what a push costs', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => uuid(1_000 + i));
  const messages = (n: number): Change[] => ids(n).map((id) => ['canvas-timeline', canvasTimelineRecordId(BOARD, id), 'create', { boardId: BOARD, clientMessageId: id, role: 'user', body: id }]);
  const shapes: Array<[string, (n: number) => Change[]]> = [
    ['object create', (n) => ids(n).map((id) => ['canvas-object', id, 'create', card()])],
    ['object no-op update', (n) => ids(n).map((id) => ['canvas-object', id, 'update', card(), 1])],
    ['object update', (n) => ids(n).map((id) => ['canvas-object', id, 'update', card('new'), 1])],
    ['object delete', (n) => ids(n).map((id) => ['canvas-object', id, 'delete', null, 2])],
    ['message create', messages],
    ['message repeat', messages],
  ];

  it('grows by a fixed number of statements per change, including the lease check', async () => {
    const cost: Record<string, number[]> = {};
    for (const n of [1, 10, 100]) {
      await sync.pg.exec(`DELETE FROM creation_session_objects; DELETE FROM creation_session_timeline; DELETE FROM sync_records WHERE entity_type <> 'canvas-board'; DELETE FROM sync_entity_mappings WHERE entity_type <> 'canvas-board'`);
      for (const [name, changes] of shapes) {
        const outcome = await sync.push('olive', changes(n)).catch((error: unknown) => [`threw ${String((error as { cause?: unknown }).cause ?? error)}`]);
        (cost[name] ??= []).push(outcome.every((status) => status === 'accepted') ? sync.lastPushStatements() : -1);
      }
    }
    if (process.env.SYNC_QUERY_COUNTS) console.log('QUERIES', JSON.stringify(cost));
    for (const [name, [one, ten, hundred]] of Object.entries(cost)) {
      const perChange = (ten! - one!) / 9;
      expect(one, name).toBeGreaterThan(0);
      expect(hundred, name).toBe(ten! + 90 * perChange);
    }
  });
});

it('regression: a later chunk observes a lease acquired after the first chunk', async () => {
  const ctx = { auth: { tenantId: 7, userId: 'eddie', role: 'developer' }, now: new Date() };
  const check = () => refuseHeldObject(sync.db, ctx, BOARD, CARD, null);
  expect(await check()).toBeNull();
  await sync.pg.query("UPDATE creation_session_objects SET locked_by = 'olive', lock_expires_at = now() + interval '1 minute' WHERE id = $1", [CARD]);
  expect(await check()).toMatchObject({ status: 'rejected', detail: 'canvas_object_locked' });
});

it('regression: two writers starting at version zero cannot both save version one', async () => {
  const now = new Date();
  const stores = storeSetFor(sync.db as unknown as Tx);
  const row = { tenantId: 7, entityType: 'canvas-media' as const, clientEntityId: uuid(85), serverId: uuid(85),
    schemaVersion: 1, version: 1, destinationKey: 'd', occurredAt: now, receivedAt: now, updatedAt: now,
    deletedAt: null, provenance: {}, payloadHash: 'h', payload: { boardId: BOARD } };
  await stores.upsertRecord(row);
  await expect(stores.upsertRecord({ ...row, payload: { boardId: uuid(86) } })).rejects.toThrow('sync_record_changed');
  expect((await sync.record('canvas-media', uuid(85)))?.payload).toEqual(row.payload);
});
