/**
 * One conversion agent at a time per project (M7).
 *
 * Two runs writing proposals for the same routes would race each other's files and
 * double the spend for one result. A conversion ticket is the one created with the
 * proposals write scope (`tasks.write_paths`, set in its creating insert —
 * {@link CONVERSION_WRITE_PATHS}), so the lock is a query, not a record kept beside
 * the ticket. Any live execution holds the lock, even if its ticket was closed or
 * archived, or an older ticket was restarted. A recently created open ticket also
 * holds the lock while its execution starts. A ticket whose run could not be started is archived by the caller.
 *
 * The check and the create are ONE step ({@link claimConversionTask}, round 5 L1): they
 * run in a transaction holding a per-project advisory lock, so two launches at once
 * serialise and the second sees the first's new ticket instead of creating its own.
 *
 * The same column is the run's write scope: every execution of the ticket, whoever
 * dispatches it, reads it from the ticket row (`runtime/cloudAgent/runWritePaths.ts`).
 */

import { and, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { inTransaction, type Db } from '../../../infrastructure/database/connection';
import { executions, tasks } from '../../../infrastructure/database/schema';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { NON_TERMINAL_TASK_STATUSES } from '../../../domain/shared/types';
import { liveRunOfTask } from '../../runtime/liveExecutionStatus';
import { PROPOSALS_DIR } from './types';

/** The write scope a conversion ticket is created with — and what marks it as one. */
export const CONVERSION_WRITE_PATHS: readonly string[] = [PROPOSALS_DIR];

/** How long a new ticket holds the lock before its run must be live: the dispatch that follows its creation. */
const START_GRACE_MS = 5 * 60_000;

/** Apply the limit only after checking every conversion ticket for live work or startup grace. */
async function openConversionTask(db: Db, tenantId: number, projectId: number): Promise<number | null> {
  const live = sql`exists (select 1 from ${executions} where ${liveRunOfTask(tenantId, tasks.id)})`;
  const starting = and(
    eq(tasks.archived, false),
    inArray(tasks.status, NON_TERMINAL_TASK_STATUSES),
    gt(tasks.createdAt, new Date(Date.now() - START_GRACE_MS)),
  );
  const [holder] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(scopedToTenant(
      tasks, tenantId,
      eq(tasks.projectId, projectId),
      sql`${tasks.writePaths} @> ${JSON.stringify(CONVERSION_WRITE_PATHS)}::jsonb`,
      or(live, starting),
    ))
    .orderBy(desc(tasks.id))
    .limit(1);
  return holder?.id ?? null;
}

export type ConversionClaim = { ok: true; taskId: number } | { ok: false; open: number };

/**
 * Check for an open conversion run and, when there is none, create the ticket with
 * `create` — atomically: both run in one transaction under a per-project advisory lock,
 * and `create` writes through the transaction handle it is given.
 *
 * `create` must not run best-effort side effects (the creation-attribution hook) on that
 * handle: one that swallows its own failed statement leaves the transaction aborted, and
 * Postgres answers the COMMIT with a silent ROLLBACK. So a statement follows `create`
 * inside the transaction: on an aborted one it fails, and the claim rejects instead of
 * returning `ok` for a ticket that was never committed (round 7, L5).
 */
export async function claimConversionTask(
  db: Db, tenantId: number, projectId: number, create: (tx: Db) => Promise<number>,
): Promise<ConversionClaim> {
  return inTransaction(db, async (tx) => {
    const q = tx as unknown as Db;
    await q.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`server-conversion:${tenantId}:${projectId}`}, 0))`);
    const open = await openConversionTask(q, tenantId, projectId);
    if (open !== null) return { ok: false, open };
    const taskId = await create(q);
    await q.execute(sql`SELECT 1`);
    return { ok: true, taskId };
  });
}
