/**
 * operationRunsRepository — the persistence of the Operations page's last-run record.
 *
 * The only reader and writer of `operation_runs`, which lives on the OPERATIONAL endpoint
 * (`siblingDatabaseOf(db, 'operational')`). A run is inserted when it starts and closed when it
 * ends, so a row left with a NULL `finished_at` is a run that never reported back.
 */
import { desc, eq } from 'drizzle-orm';
import type { Env } from '../../env';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import type { Db } from '../../infrastructure/database/connection';
import { siblingDatabaseOf } from '../../infrastructure/database/connection';
import { operationRuns } from '../../infrastructure/database/schema';
import type { OperationLastRun, OperationTrigger } from '@builderforce/operations-contract';

/** More keys than the registry will ever hold: the bound on the one read the page makes. */
const LAST_RUNS_LIMIT = 500;
export const SUMMARY_MAX_LENGTH = 1_000;

const isTrigger = (value: string): value is OperationTrigger =>
  value === 'manual' || value === 'event' || value === 'lazy' || value === 'group';

function toLastRun(row: typeof operationRuns.$inferSelect): OperationLastRun {
  const startedAt = new Date(row.startedAt);
  const finishedAt = row.finishedAt ? new Date(row.finishedAt) : null;
  return {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt ? finishedAt.toISOString() : null,
    ok: row.ok,
    summary: row.summary,
    actorUserId: row.actorUserId,
    trigger: isTrigger(row.trigger) ? row.trigger : 'manual',
    durationMs: finishedAt ? Math.max(0, finishedAt.getTime() - startedAt.getTime()) : null,
  };
}

export interface StartedRun {
  id: string;
  startedAt: Date;
}

export async function startRun(
  db: Db,
  input: { key: string; actorUserId: string | null; trigger: OperationTrigger; startedAt?: Date },
): Promise<StartedRun> {
  const startedAt = input.startedAt ?? new Date();
  const [row] = await siblingDatabaseOf(db, 'operational')
    .insert(operationRuns)
    .values({ key: input.key, startedAt, actorUserId: input.actorUserId, trigger: input.trigger })
    .returning({ id: operationRuns.id });
  return { id: row!.id, startedAt };
}

export async function finishRun(
  db: Db,
  id: string,
  outcome: { ok: boolean; summary: string | null; finishedAt?: Date },
): Promise<void> {
  await siblingDatabaseOf(db, 'operational')
    .update(operationRuns)
    .set({
      finishedAt: outcome.finishedAt ?? new Date(),
      ok: outcome.ok,
      summary: outcome.summary === null ? null : outcome.summary.slice(0, SUMMARY_MAX_LENGTH),
    })
    .where(eq(operationRuns.id, id));
}

/** The newest run of every operation, keyed by operation key: ONE bounded statement. */
export async function loadLastRuns(db: Db): Promise<Array<[string, OperationLastRun]>> {
  const rows = await siblingDatabaseOf(db, 'operational')
    .selectDistinctOn([operationRuns.key])
    .from(operationRuns)
    .orderBy(operationRuns.key, desc(operationRuns.startedAt))
    .limit(LAST_RUNS_LIMIT);
  return rows.map((row): [string, OperationLastRun] => [row.key, toLastRun(row)]);
}

const LAST_RUNS_CACHE_KEY = 'operations:last-runs';

/**
 * The trigger throttle's read: cached through `getOrSetCached`, invalidated by {@link invalidateLastRuns}
 * when a run finishes. The Operations page reads KV only (`lastRunSummaries`), never this.
 */
export async function readLastRuns(env: Env, db: Db): Promise<Map<string, OperationLastRun>> {
  const entries = await getOrSetCached(env, LAST_RUNS_CACHE_KEY, () => loadLastRuns(db), { kvTtlSeconds: 3_600, l1TtlMs: 15_000 });
  return new Map(entries);
}

/** Drop the cached last-run list: call from every writer of `operation_runs`. */
export async function invalidateLastRuns(env: Env): Promise<void> {
  await invalidateCached(env, LAST_RUNS_CACHE_KEY);
}

/** The newest run of one operation, or null when it has never run. */
export async function lastRunFor(db: Db, key: string): Promise<OperationLastRun | null> {
  const [row] = await siblingDatabaseOf(db, 'operational')
    .select()
    .from(operationRuns)
    .where(eq(operationRuns.key, key))
    .orderBy(desc(operationRuns.startedAt))
    .limit(1);
  return row ? toLastRun(row) : null;
}
