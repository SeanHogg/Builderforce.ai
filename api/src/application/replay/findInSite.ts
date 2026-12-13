/**
 * THE "load one row in scope or 404" read for the replay tables (recordings, page captures, prescriptions).
 *
 * Scope is applied in the statement, never inferred from a fetched row: the site always, and the tenant too for the
 * tables that carry it (pass `tenantColumn`). A non-uuid id and a row outside the scope are the same `NotFoundError`.
 */
import { and, eq } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../infrastructure/database/connection';
import { replayRecordings } from '../../infrastructure/database/schema';
import { NotFoundError } from '../../domain/shared/errors';
import { isUuid, type ReplayScope } from '../../domain/replay/replayScope';

/** A replay table keyed by a uuid `id` and scoped by `site_id`. */
export type SiteScopedTable = PgTable & { id: PgColumn; siteId: PgColumn };

export async function findInSite<T extends SiteScopedTable>(
  db: Db,
  table: T,
  label: string,
  scope: ReplayScope,
  id: string,
  tenantColumn?: PgColumn,
): Promise<T['$inferSelect']> {
  if (!isUuid(id)) throw new NotFoundError(label, id);
  const [row] = await db
    .select()
    .from(table as PgTable)
    .where(and(
      tenantColumn ? eq(tenantColumn, scope.tenantId) : undefined,
      eq(table.siteId, scope.siteId),
      eq(table.id, id),
    ))
    .limit(1);
  if (!row) throw new NotFoundError(label, id);
  return row as T['$inferSelect'];
}

/** One recording inside the scope (tenant AND site); 404 outside it. */
export const loadRecordingRow = (db: Db, scope: ReplayScope, recordingId: string) =>
  findInSite(db, replayRecordings, 'Recording', scope, recordingId, replayRecordings.tenantId);
