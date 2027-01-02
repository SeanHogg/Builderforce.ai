/** The history cap against real Postgres (PGlite), and that every writer of a later revision applies it. */
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const limits = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlanLimits: limits.read }));
const reported = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: reported }));
vi.mock('../schedule/armObjectSchedules', () => ({ armObjectSchedulesFor: async () => undefined }));
vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

import type { Db } from '../../infrastructure/database/connection';
import { commitBoardGraph } from '../canvas/commitBoardGraph';
import { pruneBoardHistory } from './boardHistoryCap';
import { boardSnapshotScheduler } from './boardSnapshotWriter';
import { REMOVED_ROOM_SNAPSHOTS } from './storedRoomGuard';

const BOARD = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const CAP = REMOVED_ROOM_SNAPSHOTS + 5;
const SRC = join(__dirname, '..', '..');

let client: PGlite;
let db: Db;

beforeAll(async () => {
  client = new PGlite();
  // The columns the trim touches.
  await client.exec('CREATE TABLE creation_session_snapshots (session_id uuid NOT NULL, revision bigint NOT NULL, graph jsonb, label varchar(120), PRIMARY KEY (session_id, revision))');
  db = drizzle(client) as unknown as Db;
  // The graph write itself is not under test: only what follows the batch.
  Object.assign(db, { batch: async () => undefined });
});
afterAll(async () => { await client.close(); });

beforeEach(async () => {
  reported.mockReset();
  limits.read.mockReset().mockResolvedValue({ maxCreationSessionHistory: CAP });
  await client.exec('DELETE FROM creation_session_snapshots');
  // Every second revision has a snapshot, as after synced edits; the second one is a named checkpoint.
  for (const board of [BOARD, OTHER]) {
    await client.query(`INSERT INTO creation_session_snapshots (session_id, revision, label)
      SELECT $1::uuid, n * 2, CASE WHEN n = 2 THEN 'Launch' END FROM generate_series(1, 40) AS n`, [board]);
  }
});

const revisions = async (board = BOARD) =>
  (await client.query<{ revision: number }>('SELECT revision FROM creation_session_snapshots WHERE session_id = $1 ORDER BY revision', [board])).rows.map((row) => Number(row.revision));
const newest = (count: number) => Array.from({ length: count }, (_, at) => (40 - count + 1 + at) * 2);

describe('pruneBoardHistory', () => {
  it('keeps the newest snapshots up to the cap, the named ones, and every other board', async () => {
    await pruneBoardHistory(db, undefined, { tenantId: 7, sessionId: BOARD });
    expect(reported).not.toHaveBeenCalled();
    expect(await revisions()).toEqual([4, ...newest(CAP)]);
    expect(await revisions(OTHER)).toHaveLength(40);
  });

  it('removes nothing under the cap or on an unlimited plan', async () => {
    for (const maxCreationSessionHistory of [40, -1]) {
      limits.read.mockResolvedValue({ maxCreationSessionHistory });
      await pruneBoardHistory(db, undefined, { tenantId: 7, sessionId: BOARD });
      expect(await revisions()).toHaveLength(40);
    }
  });

  it('regression: a cap that is not a number, or is negative, removes nothing', async () => {
    for (const maxCreationSessionHistory of [Number.NaN, undefined, Number.POSITIVE_INFINITY, -2]) {
      limits.read.mockResolvedValue({ maxCreationSessionHistory });
      await pruneBoardHistory(db, undefined, { tenantId: 7, sessionId: BOARD });
      expect(await revisions()).toHaveLength(40);
    }
    expect(reported).not.toHaveBeenCalled();
  });

  it('regression: the snapshots a removed room is searched for in stay, however small the cap', async () => {
    limits.read.mockResolvedValue({ maxCreationSessionHistory: 1 });
    await pruneBoardHistory(db, undefined, { tenantId: 7, sessionId: BOARD });
    expect(await revisions()).toEqual([4, ...newest(REMOVED_ROOM_SNAPSHOTS)]);
  });

  it('reports a failure and does not fail the write it follows', async () => {
    limits.read.mockRejectedValue(new Error('no plan'));
    await expect(pruneBoardHistory(db, undefined, { tenantId: 7, sessionId: BOARD })).resolves.toBeUndefined();
    expect(reported).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'pruneBoardHistory' }));
  });
});

describe('who trims', () => {
  it('regression: a graph commit trims, whoever it is for (an agent, the public API)', async () => {
    await commitBoardGraph(db, {} as never, {
      sessionId: BOARD, tenantId: 7, objects: [], connections: [], revision: 81, actorType: 'api', actorRef: 'key:1', authorUserId: null,
      eventType: 'canvas.item.created', eventPayload: {}, idempotencyKey: null, viewport: null, snapshotOnConflictDoNothing: true,
    }, { before: [], previewBefore: { preview: null } });
    expect(await revisions()).toEqual([4, ...newest(CAP)]);
  });

  it('regression: the device sync trims once per snapshot it writes', async () => {
    const trim = vi.fn(async () => undefined);
    // No such board: the snapshot has nothing to write, and the effect still runs to its end.
    const empty = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) } as unknown as Db;
    const schedule = boardSnapshotScheduler(empty, undefined, trim);
    await Promise.all([schedule(7, BOARD)(), schedule(7, BOARD)()]);
    expect(trim.mock.calls).toEqual([[{ tenantId: 7, sessionId: BOARD }]]);
  });

  it('regression: a file that writes snapshots is one that trims, or one whose caller does', () => {
    const writers = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => /\.insert\(creationSessionSnapshots\)/.test(readFileSync(join(SRC, file), 'utf8')))
      .map((file) => file.split(sep).join('/'))
      .sort();
    expect(writers).toEqual([
      'application/creation/boardSnapshotWriter.ts',
      'application/creation/creationGraphWriter.ts',
      'presentation/routes/creationSessionRoutes.ts',
    ]);
    // The routes write only named checkpoints themselves, which are kept; every later revision of theirs is a graph commit.
    for (const trimmer of ['application/canvas/commitBoardGraph.ts', 'application/creation/boardWrittenDirectly.ts', 'application/sync/syncStoresFor.ts']) {
      expect(readFileSync(join(SRC, trimmer), 'utf8')).toContain('pruneBoardHistory(');
    }
  });
});
