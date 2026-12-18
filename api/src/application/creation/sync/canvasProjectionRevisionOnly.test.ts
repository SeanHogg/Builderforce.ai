/**
 * The board record's optimistic version is what a device's header edit (rename, mode switch) is checked against
 * (`findMapping` reads `sync_records.version`). The projection re-versioned the board record whenever its server-owned
 * `canvasRevision` moved, which every object write does, the device's own included, and the presence poll's POST runs
 * the projection every few seconds. So the device's next header edit came back `base_version_conflict` and the Canvas
 * showed "1 edit needs your decision" with nobody else on the board.
 */
import { describe, expect, it } from 'vitest';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { destinationKey } from '@builderforce/local-first';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import { canvasProjectionScope, writeCanvasProjection } from './canvasSyncProjection';
import {
  desiredBoardRecords,
  isRevisionOnlyBoardChange,
  planCanvasProjection,
  type DesiredCanvasRecord,
  type ProjectedCanvasRecord,
} from './canvasProjectionPlan';

const BOARD = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-17T10:00:00Z');
const SCOPE = canvasProjectionScope(7);
const KEY = destinationKey(SCOPE.destination);
const session = { id: BOARD, title: 'builderforce.ai', mode: 'chat', status: 'active', updatedAt: NOW, canvasRevision: 9, folder: null, branchParentId: null };

const storedBoard = (payload: Record<string, unknown>, version = 4): ProjectedCanvasRecord => ({
  entityType: 'canvas-board', clientEntityId: BOARD, version, destinationKey: KEY,
  payloadHash: hashSyncPayload(payload), payload, deletedAt: null,
});

const boardOnly = (row: typeof session): DesiredCanvasRecord[] => desiredBoardRecords(row, [], []);

describe('the board record keeps its version when only its revision moved', () => {
  it('regression: the device\'s own object writes moving canvasRevision refresh the board record at its current version', () => {
    const existing = [storedBoard({ title: 'builderforce.ai', mode: 'chat', canvasRevision: 6, folder: null, branchParentId: null })];
    const plan = planCanvasProjection(boardOnly(session), existing, KEY, NOW);
    expect(plan).toEqual([expect.objectContaining({ entityType: 'canvas-board', operation: 'update', version: 4, revisionOnly: true })]);
    expect(plan[0]!.payload).toMatchObject({ canvasRevision: 9 });
  });

  it('regression: a record the device pushed ({ title, mode } only) is the same board, not a newer version', () => {
    const existing = [storedBoard({ title: 'builderforce.ai', mode: 'chat' })];
    const plan = planCanvasProjection(boardOnly(session), existing, KEY, NOW);
    expect(plan).toEqual([expect.objectContaining({ version: 4, revisionOnly: true })]);
  });

  it('regression: a genuine title change by another writer still moves the version (a stale header edit is still a conflict)', () => {
    const existing = [storedBoard({ title: 'Old name', mode: 'chat', canvasRevision: 6, folder: null, branchParentId: null })];
    const plan = planCanvasProjection(boardOnly(session), existing, KEY, NOW);
    expect(plan).toEqual([expect.objectContaining({ operation: 'update', version: 5 })]);
    expect(plan[0]!.revisionOnly).toBeUndefined();
  });

  it('isRevisionOnlyBoardChange: only for a board, and only when title, mode and the folder and lineage it carries agree', () => {
    expect(isRevisionOnlyBoardChange('canvas-board', { title: 'A', mode: 'chat', canvasRevision: 1 }, { title: 'A', mode: 'chat', canvasRevision: 2, folder: null })).toBe(true);
    expect(isRevisionOnlyBoardChange('canvas-board', { title: 'A', mode: 'chat' }, { title: 'A', mode: 'work', canvasRevision: 2 })).toBe(false);
    expect(isRevisionOnlyBoardChange('canvas-board', { title: 'A', mode: 'chat', folder: null }, { title: 'A', mode: 'chat', folder: 'Q4' })).toBe(false);
    expect(isRevisionOnlyBoardChange('canvas-board', { title: 'A', mode: 'chat', branchParentId: 'p1' }, { title: 'A', mode: 'chat', branchParentId: 'p2' })).toBe(false);
    expect(isRevisionOnlyBoardChange('canvas-object', { kind: 'note' }, { kind: 'note' })).toBe(false);
  });

  it('regression: a device-pushed record ({ title, mode }) of a board in a folder, or of a branch, is the same board, not a newer version', () => {
    const existing = [storedBoard({ title: 'builderforce.ai', mode: 'chat' })];
    const placed = { ...session, folder: 'Q4', branchParentId: '22222222-2222-4222-8222-222222222222' };
    const plan = planCanvasProjection(desiredBoardRecords(placed, [], []), existing, KEY, NOW);
    expect(plan).toEqual([expect.objectContaining({ version: 4, revisionOnly: true })]);
    expect(plan[0]!.payload).toMatchObject({ folder: 'Q4' });
  });
});

describe('writeCanvasProjection — a revision-only refresh', () => {
  const dialect = new PgDialect();

  /** A transaction that records every insert and every executed statement (rendered), and reports `rowCount` rows updated. */
  function recordingDb(rowCount: number) {
    const inserts: unknown[][] = [];
    const statements: Array<{ sql: string; params: unknown[] }> = [];
    const tx = {
      insert: () => ({
        values: (rows: unknown[]) => {
          inserts.push(rows);
          return Object.assign(Promise.resolve([]), { onConflictDoUpdate: () => ({ returning: () => Promise.resolve(rows) }) });
        },
      }),
      execute: async (query: SQL) => { statements.push(dialect.sqlToQuery(query)); return { rowCount }; },
    };
    return { inserts, statements, db: { transaction: (work: (t: unknown) => Promise<unknown>) => work(tx) } as never };
  }

  const BOARDS = [BOARD, '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
  const revisionOnlyChanges = () => BOARDS.flatMap((id, n) => planCanvasProjection(
    boardOnly({ ...session, id }),
    [{ ...storedBoard({ title: 'builderforce.ai', mode: 'chat', canvasRevision: 6 }, 4 + n), clientEntityId: id }],
    KEY,
    NOW,
  ));

  it('regression: several revision-only boards are ONE set-based UPDATE, never one write per board, and no change row', async () => {
    const { db, inserts, statements } = recordingDb(BOARDS.length);
    const changes = revisionOnlyChanges();
    expect(changes.every((change) => change.revisionOnly)).toBe(true);
    const written = await writeCanvasProjection(db, SCOPE, changes, NOW);
    expect(written).toBe(BOARDS.length);
    expect(inserts).toHaveLength(0);
    expect(statements).toHaveLength(1);
    const [update] = statements;
    expect(update!.sql).toContain('UPDATE "sync_records" AS t');
    expect(update!.sql).toContain('FROM (VALUES');
    // Kept guards: tenant, type, id, the current version, and the stored revision never moving backwards.
    expect(update!.sql).toContain('t."client_entity_id" = v.id');
    expect(update!.sql).toContain('t."entity_type" = v."entity_type__guard"');
    expect(update!.sql).toContain('t."version" = v."version__guard"');
    expect(update!.sql).toContain('t.tenant_id = ');
    expect(update!.sql).toContain("coalesce((t.payload ->> 'canvasRevision')::bigint, 0) <= coalesce((v.payload ->> 'canvasRevision')::bigint, 0)");
    // The version is a guard, never assigned: no new optimistic version.
    expect(update!.sql).not.toMatch(/"version" = CASE/);
    for (const [n, id] of BOARDS.entries()) {
      expect(update!.params).toEqual(expect.arrayContaining([id, 'canvas-board', 4 + n]));
    }
    const payloads = update!.params.filter((param): param is string => typeof param === 'string' && param.startsWith('{'));
    expect(payloads).toHaveLength(BOARDS.length);
    for (const payload of payloads) expect(JSON.parse(payload)).toMatchObject({ canvasRevision: 9 });
  });

  it('regression: a revision-only refresh beside versioned changes is still one UPDATE plus the two inserts', async () => {
    const { db, inserts, statements } = recordingDb(1);
    const [refresh] = revisionOnlyChanges();
    const created = planCanvasProjection(boardOnly({ ...session, id: '66666666-6666-4666-8666-666666666666' }), [], KEY, NOW);
    const written = await writeCanvasProjection(db, SCOPE, [refresh!, ...created], NOW);
    expect(statements).toHaveLength(1);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toHaveLength(created.length);
    expect(written).toBe(1 + created.length);
  });
});
