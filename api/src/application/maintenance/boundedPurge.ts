import { and, isNotNull, lt, or, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../infrastructure/database/connection';
import { acrossTenants, type TenantOwnedTable } from '../../infrastructure/database/tenantScope';

/**
 * boundedPurge — how the retention sweep deletes: in BOUNDED statements, sent in as few
 * neon-http round trips as the driver allows.
 *
 * WHY BOUNDED. A table that was never swept (a new registry entry, an endpoint that lost
 * its writer, a window shortened under storage pressure) can hold millions of expired
 * rows, and one unbounded DELETE over them is one huge transaction: minutes of WAL and
 * lock time on a small Neon compute, and a single failure that undoes all of it. Each
 * statement now deletes at most {@link PURGE_BATCH_ROWS}; the rest goes on the next run.
 *
 * WHY BATCHED. Each statement on neon-http is one HTTPS round trip; the registry holds
 * ~30 relations, most on two endpoints, so the purge was ~55 sequential trips. `db.batch`
 * sends one endpoint's whole set in ONE request.
 */

/**
 * Max rows one purge statement deletes. The retention pass runs daily; the busiest
 * relation measured (`tool_audit_events`) writes under ~11k rows/day, so 25k keeps any
 * table's steady state fully drained with >2x headroom, while a backlog drains by 25k a
 * day per table instead of in one statement. A full batch of every relation at this
 * bound is still a transaction the endpoint finishes in seconds.
 */
export const PURGE_BATCH_ROWS = 25_000;

/**
 * Max rows one UPDATE-based redaction rewrites. An UPDATE leaves a dead tuple per row until
 * autovacuum reclaims it, so on a database at its storage cap (core was at 504 MB of its ceiling) a 25k-row
 * rewrite bloats before it shrinks; 5k keeps the transient overshoot small and a backlog
 * still drains over successive nightly ticks.
 */
export const REDACT_BATCH_ROWS = 5_000;

/** One not-yet-executed statement `db.batch` accepts. */
export type PurgeStatement = Parameters<Db['batch']>[0][number];

/**
 * `DELETE FROM t WHERE ctid = ANY(ARRAY(SELECT ctid FROM t WHERE <expired> LIMIT n))`.
 * `ctid` (not `id`) because several swept relations — the daily rollups — have composite
 * keys; a tid lookup is the cheapest way back to the rows the subquery chose.
 * Returned UNEXECUTED so the caller can batch it.
 */
export function boundedDelete(db: Db, table: PgTable, expired: SQL): PurgeStatement {
  return db.delete(table).where(sql`ctid = any(array(select ctid from ${table} where ${expired} limit ${PURGE_BATCH_ROWS}))`);
}

/** The columns a redact blanks, keyed by the TABLE's own property names (a key the table does not have is a type error). */
export type BlankedColumns<T extends PgTable> = Partial<Record<keyof T['$inferInsert'] & string, PgColumn>>;

/**
 * THE column-level retention every registry `redact` runs (`SweptTable.redact.run`): null `columns` (keyed by property name) on the
 * rows aged past the cutoff by `age`, only where one still carries a value, so a re-run is a no-op rather than a rewrite of every
 * old page. The row itself is kept. `tenanted` declares the sweep's cross-tenant reason when the table owns a `tenantId`.
 */
export function blankColumns<T extends PgTable>(table: T, age: PgColumn, columns: BlankedColumns<T>, tenanted?: TenantOwnedTable) {
  const nulls: Record<string, null> = Object.fromEntries(Object.keys(columns).map((key) => [key, null]));
  return (db: Db, cutoff: Date) => {
    const aged = and(lt(age, cutoff), or(...Object.values<PgColumn | undefined>(columns).flatMap((column) => (column ? [isNotNull(column)] : []))));
    // The keys were checked against `T` above; the statement is built on the table's base type, whose set source takes any column key.
    return db.update<PgTable>(table).set(nulls).where(tenanted ? acrossTenants(tenanted, 'scheduled_sweep', aged) : aged);
  };
}

interface NamedPurge {
  name: string;
  statement: PurgeStatement;
}

/**
 * Run every purge for ONE endpoint in a single round trip. A neon-http batch is one
 * transaction, so one failing table would roll back all of them; on any batch error the
 * statements are re-sent one at a time so each table keeps its own best-effort isolation
 * (`onError` is told which ones failed). The per-table retry is safe: these are
 * idempotent deletes of rows past a window.
 */
export async function runPurgeBatch(db: Db, purges: NamedPurge[], onError: (name: string, error: unknown) => void): Promise<void> {
  if (purges.length === 0) return;
  const [first, ...rest] = purges.map((p) => p.statement);
  try {
    await db.batch([first!, ...rest]);
    return;
  } catch (batchError) {
    // Recorded once, then fall through to per-table: the batch error names no
    // table, the retries will (and a table that succeeds alone stays quiet).
    onError(`batch(${purges.length})`, batchError);
  }
  for (const p of purges) {
    try {
      await db.batch([p.statement]);
    } catch (error) {
      onError(p.name, error);
    }
  }
}
