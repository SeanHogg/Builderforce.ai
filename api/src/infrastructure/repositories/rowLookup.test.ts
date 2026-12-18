import { describe, it, expect, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { findOneMapped } from './rowLookup';
import { projects, tasks } from '../database/schema';

/** A recording fake of the drizzle chain: captures the table, the `where` and the `limit`. */
function fakeDb(rows: unknown[]) {
  const seen: { from?: unknown; where?: unknown; limit?: number } = {};
  const chain: Record<string, unknown> = {
    select: () => chain,
    from: (t: unknown) => { seen.from = t; return chain; },
    where: (w: unknown) => { seen.where = w; return chain; },
    limit: (n: number) => { seen.limit = n; return Promise.resolve(rows); },
  };
  return { db: chain as unknown as Parameters<typeof findOneMapped>[0], seen };
}
const dialect = new PgDialect();
const renderWhere = (w: unknown) => dialect.sqlToQuery(w as Parameters<PgDialect['sqlToQuery']>[0]);

describe('findOneMapped', () => {
  it('regression: reads one row of the given table with exactly the caller predicate and maps it', async () => {
    const { db, seen } = fakeDb([{ id: 7, name: 'p' }]);
    const toEntity = vi.fn((row: { id: number }) => ({ entityId: row.id }));
    const out = await findOneMapped(db, projects, eq(projects.id, 7), toEntity as never);
    expect(seen.from).toBe(projects);
    expect(seen.limit).toBe(1);
    const q = renderWhere(seen.where);
    expect(q.sql).toContain('"id"');
    // No predicate is added: a lookup keyed by a global id stays exactly as the caller wrote it.
    expect(q.sql).not.toContain('"tenant_id"');
    expect(q.params).toEqual([7]);
    expect(toEntity).toHaveBeenCalledTimes(1);
    expect(out).toEqual({ entityId: 7 });
  });

  it('regression: returns null and never calls the mapper when nothing matches', async () => {
    const { db } = fakeDb([]);
    const toEntity = vi.fn();
    expect(await findOneMapped(db, tasks, eq(tasks.id, 1), toEntity)).toBeNull();
    expect(toEntity).not.toHaveBeenCalled();
  });

  it('regression: awaits an async mapper (TenantRepository hydrates members)', async () => {
    const { db } = fakeDb([{ id: 3 }]);
    const out = await findOneMapped(db, projects, eq(projects.id, 3), async (row) => ({ hydrated: (row as { id: number }).id }));
    expect(out).toEqual({ hydrated: 3 });
  });
});
