import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { buildDatabase } from './connection';
import { scopedToTenant, scopedToSegment, firstInTenant, deleteInTenant } from './tenantScope';
import { timecards, freelancerInvoices, activityEvents } from './schema';

/**
 * `.toSQL()` renders a query without executing it, so no database is needed —
 * the connection string is never dialled. Built through `buildDatabase` (not a
 * raw `neon()` client) because `npm run check:db-access` bans the driver import
 * everywhere but `connection.ts` — tests included.
 */
const db = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);

const render = (where: ReturnType<typeof scopedToTenant>, table: Parameters<typeof db.select>[0] extends never ? never : typeof timecards) =>
  db.select().from(table).where(where).toSQL().sql;

/**
 * These assert the property that makes the primitive worth having: the tenant
 * predicate is ALWAYS in the emitted SQL, including when every optional condition
 * the caller passed dropped out. A bare `and(...)` returns `undefined` in that
 * case — which `.where()` accepts, silently producing an unfiltered query. That
 * is the exact shape of a cross-tenant read.
 */
describe('scopedToTenant', () => {
  it('emits the tenant predicate with no extra conditions', () => {
    const sql = render(scopedToTenant(timecards, 42), timecards);
    expect(sql).toContain('"tenant_id"');
    expect(sql).toContain('where');
  });

  it('survives conditions that are all undefined', () => {
    // The failure mode this guards: `and(undefined, undefined)` is `undefined`,
    // and `.where(undefined)` returns every row in the table — for every tenant.
    const sql = db
      .select()
      .from(freelancerInvoices)
      .where(scopedToTenant(freelancerInvoices, 7, undefined, undefined))
      .toSQL().sql;
    expect(sql).toContain('"tenant_id"');
  });

  it('ANDs the extra conditions alongside the tenant predicate', () => {
    const sql = render(
      scopedToTenant(timecards, 1, eq(timecards.status, 'submitted')),
      timecards,
    );
    expect(sql).toContain('"tenant_id"');
    expect(sql).toContain('"status"');
    expect(sql).toContain('and');
  });

  it('binds the tenant id as a parameter, not inlined text', () => {
    const q = db.select().from(timecards).where(scopedToTenant(timecards, 99)).toSQL();
    expect(q.params).toContain(99);
  });
});

/** A recording fake of the drizzle chain: captures `where`, `limit` and `returning`. */
function fakeDb(rows: unknown[]) {
  const seen: { where?: unknown; limit?: number; returning?: unknown; op?: string } = {};
  const chain: Record<string, unknown> = {
    select: () => { seen.op = 'select'; return chain; },
    delete: () => { seen.op = 'delete'; return chain; },
    from: () => chain,
    where: (w: unknown) => { seen.where = w; return chain; },
    limit: (n: number) => { seen.limit = n; return Promise.resolve(rows); },
    returning: (r: unknown) => { seen.returning = r; return Promise.resolve(rows); },
  };
  return { db: chain as unknown as Parameters<typeof firstInTenant>[0], seen };
}
const dialect = new PgDialect();
const renderWhere = (w: unknown) => dialect.sqlToQuery(w as Parameters<PgDialect['sqlToQuery']>[0]);

describe('firstInTenant', () => {
  it('scopes to the tenant, limits to one row and returns it', async () => {
    const { db: fake, seen } = fakeDb([{ id: 'a' }]);
    const row = await firstInTenant(fake, timecards, 5, eq(timecards.status, 'submitted'));
    const q = renderWhere(seen.where);
    expect(q.sql).toContain('"tenant_id"');
    expect(q.sql).toContain('"status"');
    expect(q.params).toContain(5);
    expect(seen.limit).toBe(1);
    expect(row).toEqual({ id: 'a' });
  });

  it('returns null when nothing matches', async () => {
    const { db: fake } = fakeDb([]);
    expect(await firstInTenant(fake, timecards, 5, eq(timecards.status, 'x'))).toBeNull();
  });

  it('ANDs additional conditions beside the tenant predicate', async () => {
    const { db: fake, seen } = fakeDb([]);
    await firstInTenant(fake, timecards, 8, eq(timecards.status, 'a'), eq(timecards.id, 3 as unknown as string));
    const q = renderWhere(seen.where);
    expect(q.sql).toContain('"tenant_id"');
    expect(q.params).toEqual(expect.arrayContaining([8, 'a', 3]));
  });
});

describe('deleteInTenant', () => {
  it('scopes the delete to the tenant and the id, returning the id column', async () => {
    const { db: fake, seen } = fakeDb([{ id: 9 }]);
    const deleted = await deleteInTenant(fake, timecards, 6, timecards.id, 9);
    const q = renderWhere(seen.where);
    expect(q.sql).toContain('"tenant_id"');
    expect(q.sql).toContain('"id"');
    expect(q.params).toEqual(expect.arrayContaining([6, 9]));
    expect(seen.op).toBe('delete');
    expect(seen.returning).toEqual({ id: timecards.id });
    expect(deleted).toBe(true);
  });

  it('is false when no row matched (caller throws its own 404)', async () => {
    const { db: fake } = fakeDb([]);
    expect(await deleteInTenant(fake, timecards, 6, timecards.id, 9)).toBe(false);
  });
});

describe('scopedToSegment', () => {
  it('emits both the tenant and the segment predicate', () => {
    const q = db
      .select()
      .from(activityEvents)
      .where(scopedToSegment(activityEvents, 3, '00000000-0000-0000-0000-000000000000'))
      .toSQL();
    expect(q.sql).toContain('"tenant_id"');
    expect(q.sql).toContain('"segment_id"');
    expect(q.params).toContain(3);
  });
});
