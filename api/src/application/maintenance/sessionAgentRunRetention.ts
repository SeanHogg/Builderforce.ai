/**
 * Retention for session-agent runs (`runs`, kinds `session_agent*`). Their steps hold call arguments and read-back board
 * content, so they go:
 *   - with their session: once `softDeletePurge` has removed it for good. A deleted session can be restored until then, and
 *     comes back with its runs;
 *   - once unchanged for longer than the tenant's PLAN keeps history: the window of `planHistoryRetention`, read through its
 *     own helper. A plan that keeps everything is left out there, so its runs go only with their session.
 * An active run is never touched: one that is `running` counts as over only once it has gone silent, as it does everywhere else.
 *
 * Not a `SWEPT_TABLES` entry: `runs` is a shared kernel table, and that registry also grants an exclusive-lock rewrite.
 *
 * `parent_run_id` has no foreign key, so nothing cascades. The rows under the expired runs are deleted first, found through their
 * parent, and a run only once nothing is left under it: a bounded delete that stops part way never leaves rows nobody can find.
 */
import { and, eq, inArray, isNotNull, lt, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import { alias, type PgColumn } from 'drizzle-orm/pg-core';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessions, runs } from '../../infrastructure/database/schema';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { DAY_MS } from '../../domain/shared/time';
import { CHECK_KIND, CONTROL_KIND, RUN_KIND, RUN_SILENT_AFTER_MS, STEP_KIND } from '../canvas/agents/runs/sessionAgentRunModel';
import { boundedDelete, runPurgeBatch } from './boundedPurge';
import { PLAN_HISTORY_TENANT_CHUNK, tenantsByHistoryWindow, type NamedPurgeStatement } from './planHistoryRetention';

const parent = alias(runs, 'session_agent_run');
const child = alias(runs, 'session_agent_child');

type RunColumns = Record<'tenantId' | 'status' | 'updatedAt' | 'input', PgColumn>;
/** Which runs are to go, over `runs` or an alias of it. */
type Expired = (table: RunColumns) => SQL;

/** Runs that are over and whose session no longer exists. */
const sessionPurged = (db: Db, now: Date): Expired => (table) => {
  const sessionId = sql`(${table.input}->>'sessionId')::uuid`;
  return and(
    or(ne(table.status, 'running'), lt(table.updatedAt, new Date(now.getTime() - RUN_SILENT_AFTER_MS))),
    isNotNull(sessionId),
    notExists(db.select({ id: creationSessions.id }).from(creationSessions)
      .where(acrossTenants(creationSessions, 'scheduled_sweep', eq(creationSessions.id, sessionId)))),
  )!;
};

/** These tenants' runs unchanged since `cutoff`. A working run reports every few seconds, so its `updated_at` is never that old. */
const pastPlanWindow = (tenantIds: readonly number[], cutoff: Date): Expired => (table) =>
  and(inArray(table.tenantId, [...tenantIds]), lt(table.updatedAt, cutoff))!;

/** The two bounded deletes for one set of expired runs, in the order they must run. */
function deletesOf(db: Db, label: string, expired: Expired): NamedPurgeStatement[] {
  const expiredParents = db.select({ id: parent.id }).from(parent)
    .where(acrossTenants(parent, 'scheduled_sweep', eq(parent.kind, RUN_KIND), expired(parent)));
  return [
    {
      name: `runs.session_agent_children@${label}`,
      statement: boundedDelete(db, runs, acrossTenants(runs, 'scheduled_sweep',
        inArray(runs.kind, [STEP_KIND, CHECK_KIND, CONTROL_KIND]), inArray(runs.parentRunId, expiredParents))),
    },
    {
      name: `runs.session_agent@${label}`,
      statement: boundedDelete(db, runs, acrossTenants(runs, 'scheduled_sweep',
        eq(runs.kind, RUN_KIND), expired(runs),
        notExists(db.select({ id: child.id }).from(child).where(acrossTenants(child, 'scheduled_sweep', eq(child.parentRunId, runs.id)))))),
    },
  ];
}

/** Purge them in one batched round trip. `onError` is told which statement failed; a backlog drains over successive runs. */
export async function runSessionAgentRunRetention(db: Db, now: Date, onError: (name: string, error: unknown) => void): Promise<void> {
  const purges = deletesOf(db, 'session_purged', sessionPurged(db, now));
  for (const [days, ids] of await tenantsByHistoryWindow(db, now)) {
    const cutoff = new Date(now.getTime() - days * DAY_MS);
    for (let i = 0; i < ids.length; i += PLAN_HISTORY_TENANT_CHUNK) {
      purges.push(...deletesOf(db, `plan:${days}d#${i / PLAN_HISTORY_TENANT_CHUNK}`, pastPlanWindow(ids.slice(i, i + PLAN_HISTORY_TENANT_CHUNK), cutoff)));
    }
  }
  await runPurgeBatch(db, purges, onError);
}
