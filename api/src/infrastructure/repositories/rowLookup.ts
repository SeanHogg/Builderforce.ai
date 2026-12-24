import { desc, eq, type SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../database/connection';

/** A table every row of which belongs to one tenant and has a creation time. */
type TenantTimedTable = PgTable & { tenantId: AnyPgColumn; createdAt: AnyPgColumn };

/**
 * The ONE "a tenant's newest rows, mapped" read the repositories share (`listForTenant`,
 * `findByTenant`, ...): `WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2`. Tenant-scoped by
 * construction, so no caller can forget the predicate.
 */
export async function latestRowsForTenant<T extends TenantTimedTable, E>(
  db: Db,
  table: T,
  tenantId: number,
  limit: number,
  toEntity: (row: T['$inferSelect']) => E,
): Promise<E[]> {
  const rows = await db
    .select()
    .from(table as PgTable)
    .where(eq(table.tenantId, tenantId))
    .orderBy(desc(table.createdAt))
    .limit(limit);
  return rows.map((row) => toEntity(row as T['$inferSelect']));
}

/**
 * The ONE "select the first row matching `where`, map it to a domain entity, else null" lookup the
 * repositories share (`findById`, `findByEmail`, `findBySlug`, ...).
 *
 * It adds NO predicate of its own: `where` carries exactly the scoping the calling method has, so a
 * lookup that is tenant-scoped today passes its `scopedToTenant(...)` here and one that is keyed by a
 * global id passes the bare id predicate. The tenant-scoped row-only counterpart is `firstInTenant`
 * (database/tenantScope.ts).
 *
 * `toEntity` may be async (TenantRepository hydrates members), and is called only when a row exists.
 */
export async function findOneMapped<T extends PgTable, E>(
  db: Db,
  table: T,
  where: SQL,
  toEntity: (row: T['$inferSelect']) => E | Promise<E>,
): Promise<E | null> {
  const [row] = await db.select().from(table as PgTable).where(where).limit(1);
  return row ? toEntity(row as T['$inferSelect']) : null;
}
