import { describe, it, expect } from 'vitest';
import { asc, desc, eq } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  deleteByIdInTenantOrThrow,
  deleteInTenantOrThrow,
  existsInTenant,
  firstInTenantAs,
  listInTenant,
  listNewestInTenant,
  listWhere,
} from './tenantQueries';
import { timecards } from './schema';

type AnyDb = Parameters<typeof existsInTenant>[0];

/** A recording fake of the drizzle chain; every terminal resolves to `rows`. */
function fakeDb(rows: unknown[]) {
  const seen: { where?: unknown; limit?: number; order?: unknown[]; op?: string; limitCalls: number } = { limitCalls: 0 };
  const result = () => Promise.resolve(rows);
  const chain: Record<string, unknown> = {
    select: () => { seen.op = 'select'; return chain; },
    delete: () => { seen.op = 'delete'; return chain; },
    from: () => chain,
    where: (w: unknown) => { seen.where = w; return chain; },
    orderBy: (...o: unknown[]) => { seen.order = o; return chain; },
    limit: (n: number) => { seen.limit = n; seen.limitCalls += 1; return result(); },
    returning: () => result(),
    then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => result().then(resolve, reject),
  };
  return { db: chain as unknown as AnyDb, seen };
}
const dialect = new PgDialect();
const renderWhere = (w: unknown) => dialect.sqlToQuery(w as Parameters<PgDialect['sqlToQuery']>[0]);

describe('deleteInTenantOrThrow', () => {
  it('resolves when a row was deleted, scoped to tenant and id', async () => {
    const { db, seen } = fakeDb([{ id: 'x' }]);
    await expect(deleteInTenantOrThrow(db, timecards, 6, timecards.id, 'x', () => new Error('nope'))).resolves.toBeUndefined();
    const q = renderWhere(seen.where);
    expect(q.sql).toContain('"tenant_id"');
    expect(q.params).toEqual(expect.arrayContaining([6, 'x']));
  });

  it('throws the caller-supplied error when nothing was deleted', async () => {
    const { db } = fakeDb([]);
    const err = new Error('custom 404');
    await expect(deleteInTenantOrThrow(db, timecards, 6, timecards.id, 'x', () => err)).rejects.toBe(err);
  });
});

describe('firstInTenantAs', () => {
  it('maps the row, scoped to tenant and the extra predicates, capped at one row', async () => {
    const { db, seen } = fakeDb([{ id: 'a', status: 'draft' }]);
    const out = await firstInTenantAs(
      (r) => `mapped:${r.id}`,
      db, timecards, 5, eq(timecards.id, 'a'), eq(timecards.status, 'draft'),
    );
    expect(out).toBe('mapped:a');
    const q = renderWhere(seen.where);
    expect(q.sql).toContain('"tenant_id"');
    expect(q.params).toEqual(expect.arrayContaining([5, 'a', 'draft']));
    expect(seen.limit).toBe(1);
  });

  it('returns null without calling map when no row matches', async () => {
    const { db } = fakeDb([]);
    let called = false;
    const out = await firstInTenantAs(() => { called = true; return 1; }, db, timecards, 5, eq(timecards.id, 'a'));
    expect(out).toBeNull();
    expect(called).toBe(false);
  });

  it('awaits an async map', async () => {
    const { db } = fakeDb([{ id: 'a' }]);
    expect(await firstInTenantAs(async (r) => ({ id: r.id }), db, timecards, 5, eq(timecards.id, 'a'))).toEqual({ id: 'a' });
  });
});

describe('existsInTenant', () => {
  it('is true when a row matches, scoped to tenant + predicates, limit 1', async () => {
    const { db, seen } = fakeDb([{ one: 1 }]);
    expect(await existsInTenant(db, timecards, 7, eq(timecards.id, 'a'), eq(timecards.status, 'draft'))).toBe(true);
    const q = renderWhere(seen.where);
    expect(q.sql).toContain('"tenant_id"');
    expect(q.params).toEqual(expect.arrayContaining([7, 'a', 'draft']));
    expect(seen.limit).toBe(1);
  });

  it('is false when nothing matches', async () => {
    const { db } = fakeDb([]);
    expect(await existsInTenant(db, timecards, 7, eq(timecards.id, 'a'))).toBe(false);
  });
});

describe('listWhere', () => {
  it('uses the explicit where verbatim, orders and limits', async () => {
    const { db, seen } = fakeDb([{ id: 'a' }]);
    const where = eq(timecards.status, 'paid');
    const rows = await listWhere(db, timecards, where, { orderBy: [asc(timecards.id)], limit: 3 });
    expect(rows).toEqual([{ id: 'a' }]);
    expect(seen.where).toBe(where);
    expect(seen.order).toHaveLength(1);
    expect(seen.limit).toBe(3);
  });

  it('is unbounded without a limit', async () => {
    const { db, seen } = fakeDb([{ id: 'a' }]);
    await listWhere(db, timecards, eq(timecards.status, 'paid'), { orderBy: [asc(timecards.id)] });
    expect(seen.limitCalls).toBe(0);
  });
});

describe('listInTenant', () => {
  it('scopes to the tenant, orders by the given terms and applies the limit', async () => {
    const { db, seen } = fakeDb([{ id: 'a' }]);
    const rows = await listInTenant(db, timecards, 9, { orderBy: [desc(timecards.createdAt), asc(timecards.id)], limit: 25 });
    expect(rows).toEqual([{ id: 'a' }]);
    expect(renderWhere(seen.where).params).toContain(9);
    expect(seen.order).toHaveLength(2);
    expect(seen.limit).toBe(25);
  });

  it('is unbounded when no limit is given', async () => {
    const { db, seen } = fakeDb([{ id: 'a' }, { id: 'b' }]);
    const rows = await listInTenant(db, timecards, 9, { orderBy: [asc(timecards.id)] });
    expect(rows).toHaveLength(2);
    expect(seen.limitCalls).toBe(0);
  });

  it('ANDs extra predicates beside the tenant', async () => {
    const { db, seen } = fakeDb([]);
    await listInTenant(db, timecards, 9, { orderBy: [asc(timecards.id)], where: [eq(timecards.status, 'paid'), undefined] });
    expect(renderWhere(seen.where).params).toEqual(expect.arrayContaining([9, 'paid']));
  });
});

describe('deleteByIdInTenantOrThrow', () => {
  it('deletes by the table id inside the tenant and resolves { deleted: id }', async () => {
    const { db, seen } = fakeDb([{ id: 'x' }]);
    await expect(deleteByIdInTenantOrThrow(db, timecards, 6, 'x', () => new Error('nope'))).resolves.toEqual({ deleted: 'x' });
    expect(seen.op).toBe('delete');
    const q = renderWhere(seen.where);
    expect(q.sql).toContain('"tenant_id"');
    expect(q.sql).toContain('"id"');
    expect(q.params).toEqual(expect.arrayContaining([6, 'x']));
  });

  it('throws the caller-supplied error when nothing was deleted', async () => {
    const { db } = fakeDb([]);
    const err = new Error('custom 404');
    await expect(deleteByIdInTenantOrThrow(db, timecards, 6, 'x', () => err)).rejects.toBe(err);
  });
});

describe('listNewestInTenant', () => {
  it('scopes to the tenant, orders created_at desc, applies the limit and the map', async () => {
    const { db, seen } = fakeDb([{ id: 'a' }, { id: 'b' }]);
    const out = await listNewestInTenant((r) => `v:${r.id}`, db, timecards, 9, 7);
    expect(out).toEqual(['v:a', 'v:b']);
    expect(renderWhere(seen.where).params).toContain(9);
    expect(seen.order).toHaveLength(1);
    const orderSql = dialect.sqlToQuery(seen.order![0] as Parameters<PgDialect['sqlToQuery']>[0]).sql;
    expect(orderSql).toContain('"created_at" desc');
    expect(seen.limit).toBe(7);
  });
});
