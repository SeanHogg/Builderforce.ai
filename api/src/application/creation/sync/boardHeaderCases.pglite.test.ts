/** A board's header over the real importer, on real Postgres: the cases the devices' fake server is held to as well. */
import { getTableColumns } from 'drizzle-orm';
import { BOARD_HEADER_CASES } from '@builderforce/creation-canvas-contract/testing';
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { creationSessions } from '../../../infrastructure/database/schema';
import { canvasSyncDatabase, uuid, type CanvasSyncDatabase } from './__fixtures__/canvasSyncPglite';

vi.mock('../../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: async () => undefined }));
vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

const BOARD = uuid(1);

let sync: CanvasSyncDatabase;
beforeAll(async () => { sync = await canvasSyncDatabase(); });
afterAll(() => sync?.close());
beforeEach(() => sync.reset());

it.each(BOARD_HEADER_CASES.map((entry) => [entry.name, entry] as const))('regression: %s', async (_name, { writes, stored }) => {
  const answers: string[] = [];
  for (const { operation, payload, base } of writes) answers.push(...await sync.push('olive', [['canvas-board', BOARD, operation, payload, base]]));
  expect(answers).toEqual(writes.map(({ answer }) => answer));

  const { version, title, mode, folder } = stored;
  const record = (await sync.record('canvas-board', BOARD))!;
  expect({ version: record.version, title: record.payload?.title, mode: record.payload?.mode, folder: record.payload?.folder }).toEqual({ version, title, mode, folder });
  // The session itself, and so every list of it, says the same.
  const { rows } = await sync.pg.query(
    `SELECT s.title, s.mode, f.name AS folder FROM creation_sessions s LEFT JOIN creation_session_folders f ON f.id = s.folder_id WHERE s.id = $1`, [BOARD]);
  expect(rows).toEqual([{ title, mode, folder: folder ?? null }]);
});

it.each<[string, number, () => Promise<unknown>]>([
  ['a device', 2, () => sync.push('olive', [['canvas-board', BOARD, 'delete', null, 1]])],
  ['the sessions list', 1, () => sync.pg.query(`UPDATE creation_sessions SET status = 'deleted' WHERE id = $1`, [BOARD])],
])('regression: a board deleted from %s takes no object, and is answered as deleted when it is renamed or made again', async (_where, version, remove) => {
  await sync.push('olive', [['canvas-board', BOARD, 'create', { title: UNNAMED_SESSION }]]);
  await remove();
  const note = { boardId: BOARD, kind: 'sticky', canvasData: { x: 1 }, content: { title: 'Note' } };
  expect(await sync.push('olive', [['canvas-board', BOARD, 'create', { title: UNNAMED_SESSION }]])).toEqual(['rejected:canvas_board_deleted']);
  expect(await sync.push('olive', [['canvas-board', BOARD, 'create', { title: 'Plans' }]])).toEqual(['rejected:canvas_board_deleted']);
  // Over the version the device knows, and over an older one.
  for (const base of [version, 1]) {
    expect(await sync.push('olive', [['canvas-board', BOARD, 'update', { title: 'Late', titleWas: null }, base]])).toEqual(['rejected:canvas_board_deleted']);
  }
  expect(await sync.push('olive', [['canvas-object', uuid(2), 'create', note]])).toEqual(['rejected:canvas_board_deleted']);
});

it('regression: the name a rename takes the place of is not stored', async () => {
  await sync.push('olive', [['canvas-board', BOARD, 'create', { title: UNNAMED_SESSION }], ['canvas-board', BOARD, 'update', { title: 'Plans', titleWas: null }, 1]]);
  expect((await sync.record('canvas-board', BOARD))!.payload).toEqual({ title: 'Plans', mode: 'chat' });
});

it('a session written with no title has the name of a session nobody named', () => {
  expect(getTableColumns(creationSessions).title.default).toBe(UNNAMED_SESSION);
});
