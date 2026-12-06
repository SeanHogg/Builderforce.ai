import { sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';

/**
 * THE database-size query.
 *
 * The storage-pressure sweep (what it compresses) and the platform-health panel (what the
 * operator reads) each ran their own `SELECT current_database(), pg_database_size(...)`.
 * They must read one number — a console that says "fine" on the morning the sweep starts
 * deleting history is a bug — so the statement lives here, once.
 *
 * `pg_database_size` and not a sum over `pg_total_relation_size`: the gap between them is
 * exactly the part a table-by-table view cannot see (system-catalog indexes, TOAST, the
 * free space a bloated relation still holds).
 */
export interface DatabaseSize {
  databaseName: string | null;
  totalBytes: number;
}

/** The endpoint's database name and total size in bytes. Throws when the endpoint cannot be reached. */
export async function queryDatabaseSize(db: Db): Promise<DatabaseSize> {
  const [row] = (await db.execute(sql`
    SELECT current_database() AS "databaseName",
           pg_database_size(current_database())::bigint AS "totalBytes"
  `)).rows as Array<{ databaseName: string; totalBytes: number | string }>;
  return { databaseName: row?.databaseName ?? null, totalBytes: Number(row?.totalBytes ?? 0) };
}
