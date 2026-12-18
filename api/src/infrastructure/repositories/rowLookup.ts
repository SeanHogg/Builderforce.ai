import type { SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../database/connection';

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
