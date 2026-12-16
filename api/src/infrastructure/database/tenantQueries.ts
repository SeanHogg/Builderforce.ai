/**
 * Tenant-scoped query shapes built on {@link scopedToTenant}.
 *
 * Sibling of `tenantScope.ts` (which holds the predicates and the two primitive
 * row helpers, `firstInTenant` / `deleteInTenant`). Everything here applies the
 * tenant predicate itself, so a caller cannot omit it, and every statement is
 * the one the call sites used to hand-write — same table, same tenant, same
 * extra predicates.
 */

import { desc, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from './connection';
import {
  deleteInTenant,
  firstInTenant,
  scopedToTenant,
  type TenantOwnedTable,
} from './tenantScope';

/**
 * {@link deleteInTenant}, throwing `notFound()` when nothing was deleted.
 * Each caller keeps its own error class and message.
 */
export async function deleteInTenantOrThrow<T extends TenantOwnedTable & PgTable & { id: PgColumn }>(
  db: Db,
  table: T,
  tenantId: number,
  idCol: T['id'],
  id: string | number,
  notFound: () => Error,
): Promise<void> {
  if (!(await deleteInTenant(db, table, tenantId, idCol, id))) throw notFound();
}

/**
 * {@link deleteInTenantOrThrow} on the table's own `id` column, resolving
 * `{ deleted: id }` (the shape every "delete by id" endpoint returns).
 */
export async function deleteByIdInTenantOrThrow<I extends string | number>(
  db: Db,
  table: TenantOwnedTable & PgTable & { id: PgColumn },
  tenantId: number,
  id: I,
  notFound: () => Error,
): Promise<{ deleted: I }> {
  await deleteInTenantOrThrow(db, table, tenantId, table.id, id, notFound);
  return { deleted: id };
}

/**
 * {@link firstInTenant} followed by `row ? map(row) : null`.
 */
export async function firstInTenantAs<T extends TenantOwnedTable & PgTable, R>(
  map: (row: T['$inferSelect']) => R | Promise<R>,
  db: Db,
  table: T,
  tenantId: number,
  predicate: SQL,
  ...moreConditions: Array<SQL | undefined>
): Promise<R | null> {
  const row = await firstInTenant(db, table, tenantId, predicate, ...moreConditions);
  return row ? map(row) : null;
}

/**
 * Whether any row of `table` matches `predicate` inside `tenantId`
 * (`select … where(scopedToTenant(…)).limit(1)` then `!!row`).
 */
export async function existsInTenant(
  db: Db,
  table: TenantOwnedTable & PgTable,
  tenantId: number,
  predicate: SQL,
  ...moreConditions: Array<SQL | undefined>
): Promise<boolean> {
  const rows = await db
    .select({ one: sql<number>`1` })
    .from(table)
    .where(scopedToTenant(table, tenantId, predicate, ...moreConditions))
    .limit(1);
  return rows.length > 0;
}

export interface ListInTenantOptions {
  /** ORDER BY terms, in order (`desc(col)`, `asc(col)` or a bare column, which sorts ascending). */
  orderBy: Array<SQL | PgColumn>;
  /** Omit for an unbounded list. */
  limit?: number;
  /** Extra predicates ANDed with the tenant predicate. */
  where?: Array<SQL | undefined>;
}

/**
 * Core ordered list: rows of `table` matching an EXPLICIT `where`, ordered,
 * optionally limited. The caller builds the tenant predicate itself
 * (`scopedToTenant`, `scopedToNullableTenant`, …), so this works for tables
 * whose tenancy is nullable. Prefer {@link listInTenant} for the plain case.
 */
export async function listWhere<T extends PgTable>(
  db: Db,
  table: T,
  where: SQL,
  options: Pick<ListInTenantOptions, 'orderBy' | 'limit'>,
): Promise<Array<T['$inferSelect']>> {
  const ordered = db.select().from(table as PgTable).where(where).orderBy(...options.orderBy);
  const rows = options.limit === undefined ? await ordered : await ordered.limit(options.limit);
  return rows as Array<T['$inferSelect']>;
}

/**
 * Every row of `table` inside `tenantId`, ordered, optionally limited
 * (`select().from(t).where(scopedToTenant(…)).orderBy(…).limit(n)`).
 */
export async function listInTenant<T extends TenantOwnedTable & PgTable>(
  db: Db,
  table: T,
  tenantId: number,
  options: ListInTenantOptions,
): Promise<Array<T['$inferSelect']>> {
  return listWhere(db, table, scopedToTenant(table, tenantId, ...(options.where ?? [])), options);
}

/**
 * The tenant's rows newest-first by `createdAt`, limited, mapped to a view
 * ({@link listInTenant} with `orderBy: [desc(createdAt)]`, then `.map(map)`).
 */
export async function listNewestInTenant<T extends TenantOwnedTable & PgTable & { createdAt: PgColumn }, R>(
  map: (row: T['$inferSelect']) => R,
  db: Db,
  table: T,
  tenantId: number,
  limit: number,
): Promise<R[]> {
  const rows = await listInTenant(db, table, tenantId, { orderBy: [desc(table.createdAt)], limit });
  return rows.map(map);
}
