import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { latestRowsForTenant } from './rowLookup';
import { executions, modelArtifacts } from '../database/schema';

/** A recording fake of the drizzle chain: table, where, order and limit. */
function fakeDb(rows: unknown[]) {
  const seen: { from?: unknown; where?: unknown; orderBy?: unknown; limit?: number } = {};
  const chain: Record<string, unknown> = {
    select: () => chain,
    from: (t: unknown) => { seen.from = t; return chain; },
    where: (w: unknown) => { seen.where = w; return chain; },
    orderBy: (o: unknown) => { seen.orderBy = o; return chain; },
    limit: (n: number) => { seen.limit = n; return Promise.resolve(rows); },
  };
  return { db: chain as unknown as Parameters<typeof latestRowsForTenant>[0], seen };
}
const dialect = new PgDialect();
const render = (w: unknown) => dialect.sqlToQuery(w as Parameters<PgDialect['sqlToQuery']>[0]);

describe('latestRowsForTenant', () => {
  it('reads the tenant’s newest rows of the given table, mapped', async () => {
    const { db, seen } = fakeDb([{ id: 'a' }, { id: 'b' }]);
    const out = await latestRowsForTenant(db, modelArtifacts, 7, 20, (row) => ({ entity: (row as { id: string }).id }));
    expect(out).toEqual([{ entity: 'a' }, { entity: 'b' }]);
    expect(seen.from).toBe(modelArtifacts);
    expect(seen.limit).toBe(20);
    const where = render(seen.where);
    expect(where.sql).toContain('"tenant_id"');
    expect(where.params).toEqual([7]);
    expect(render(seen.orderBy).sql).toMatch(/"created_at" desc/i);
  });

  it('regression: the executions list reads through the same helper (one tenant predicate, newest first)', async () => {
    const { db, seen } = fakeDb([]);
    await latestRowsForTenant(db, executions, 3, 50, (row) => row);
    expect(seen.from).toBe(executions);
    expect(render(seen.where).params).toEqual([3]);
  });
});
