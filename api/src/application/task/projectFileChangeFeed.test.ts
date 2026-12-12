/**
 * The project-wide changes feed behind the cloud Changes sheet: both halves merged,
 * newest per (task, path), a bounded statement count (no per-task N+1), and tenancy +
 * project scope stated in every statement.
 */
import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { latestChangePerTaskPath, readProjectFileChanges, type ProjectFileChange } from './projectFileChangeFeed';
import type { Db } from '../../infrastructure/database/connection';

/** A `Db` double: each `select*` call is one statement; its rows are queued in call order. */
function fakeDb(rowsInOrder: unknown[][]) {
  const wheres: unknown[] = [];
  let selects = 0;
  const makeChain = (rows: unknown[]) => {
    const chain: Record<string, unknown> = {};
    for (const m of ['from', 'innerJoin', 'orderBy', 'limit']) chain[m] = () => chain;
    chain.where = (w: unknown) => { wheres.push(w); return chain; };
    chain.then = (resolve: (v: unknown) => void, reject: (e: unknown) => void) => Promise.resolve(rows).then(resolve, reject);
    return chain;
  };
  const next = () => makeChain(rowsInOrder[selects++] ?? []);
  const db = { select: next, selectDistinctOn: next } as unknown as Db;
  return { db, selects: () => selects, wheres };
}

const at = (iso: string) => new Date(iso);

describe('latestChangePerTaskPath', () => {
  const row = (taskId: number, path: string, iso: string, change: ProjectFileChange['change'] = 'modified'): ProjectFileChange =>
    ({ taskId, path, change, agent: 'a', createdAt: at(iso) });

  it('keeps the newest change per (task, path), newest first', () => {
    const out = latestChangePerTaskPath([
      row(1, 'a.ts', '2026-01-01T00:00:00Z'),
      row(1, 'a.ts', '2026-01-03T00:00:00Z', 'deleted'),
      row(2, 'a.ts', '2026-01-02T00:00:00Z'),
    ], 10);
    expect(out.map((r) => [r.taskId, r.change])).toEqual([[1, 'deleted'], [2, 'modified']]);
  });

  it('caps the result', () => {
    const rows = [1, 2, 3].map((i) => row(i, `f${i}.ts`, `2026-01-0${i}T00:00:00Z`));
    expect(latestChangePerTaskPath(rows, 2).map((r) => r.taskId)).toEqual([3, 2]);
  });
});

describe('readProjectFileChanges', () => {
  const dispatchOutput = JSON.stringify({ files: [{ path: 'src/b.ts', status: 'created' }] });

  it('merges the table half and the dispatch half, newest first', async () => {
    const { db } = fakeDb([
      [{ taskId: 1, path: 'src/a.ts', change: 'modified', agent: 'host', createdAt: at('2026-01-01T00:00:00Z') }],
      [{ taskId: 2, role: 'coder', output: dispatchOutput, updatedAt: at('2026-01-02T00:00:00Z') }],
      [],
    ]);
    const feed = await readProjectFileChanges(db, 5, 9);
    expect(feed.changes.map((c) => [c.taskId, c.path, c.change, c.agent])).toEqual([
      [2, 'src/b.ts', 'created', 'coder'],
      [1, 'src/a.ts', 'modified', 'host'],
    ]);
    expect(feed.running).toBe(false);
  });

  it('is running when the project has an in-flight execution', async () => {
    const { db } = fakeDb([[], [], [{ id: 77 }]]);
    expect((await readProjectFileChanges(db, 5, 9)).running).toBe(true);
  });

  it('ignores a dispatch with no task and prose-only output', async () => {
    const { db } = fakeDb([[], [
      { taskId: null, role: 'x', output: dispatchOutput, updatedAt: at('2026-01-02T00:00:00Z') },
      { taskId: 3, role: 'x', output: 'Pushed 2 files.', updatedAt: at('2026-01-02T00:00:00Z') },
    ], []]);
    expect((await readProjectFileChanges(db, 5, 9)).changes).toEqual([]);
  });

  it('issues a constant three statements however many tasks and files there are (no N+1)', async () => {
    const many = Array.from({ length: 50 }, (_, i) => ({
      taskId: i + 1, path: `f${i}.ts`, change: 'modified', agent: 'h', createdAt: at('2026-01-01T00:00:00Z'),
    }));
    const { db, selects } = fakeDb([many, [], []]);
    const feed = await readProjectFileChanges(db, 5, 9);
    expect(feed.changes).toHaveLength(50);
    expect(selects()).toBe(3);
  });

  it('scopes every statement to the tenant and the project', async () => {
    const { db, wheres } = fakeDb([[], [], []]);
    await readProjectFileChanges(db, 5, 9);
    expect(wheres).toHaveLength(3);
    const dialect = new PgDialect();
    for (const w of wheres) {
      const { params } = dialect.sqlToQuery(w as never);
      expect(params).toContain(5);
      expect(params).toContain(9);
    }
  });

  it('regression: caps the result at the requested limit', async () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({
      taskId: i + 1, path: 'a.ts', change: 'created', agent: 'h', createdAt: at(`2026-01-0${i + 1}T00:00:00Z`),
    }));
    const { db } = fakeDb([rows, [], []]);
    expect((await readProjectFileChanges(db, 5, 9, { limit: 2 })).changes).toHaveLength(2);
  });
});
