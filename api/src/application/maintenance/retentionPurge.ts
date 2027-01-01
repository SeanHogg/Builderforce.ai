import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Retention purge — daily deletion of rows from append-only diagnostic/telemetry
 * tables that would otherwise grow unbounded. Run as an operation
 * from the admin Operations page, mirroring the vendor-health operation.
 *
 * WHICH tables and HOW LONG each keeps is not decided here: it is the shared
 * {@link SWEPT_TABLES} registry, because the vacuum sweep that reclaims the space
 * these deletes free has to act on exactly the same set. Add a new unbounded log
 * table THERE — one place, one policy (DRY).
 *
 * Almost every table in that registry is a diagnostic/event log (no business records),
 * so deletion is safe and never cascades to domain data; the two that are not say so in
 * their own entry (see the registry's own header). The two policies that genuinely
 * cannot be registry entries — a row-level EXPIRY on domain data, and a COLUMN-level
 * window on a relation with live business writers — are declared alongside it in
 * {@link runRetentionPurge}.
 *
 * COMPRESSIBLE UNDER PRESSURE. The windows above are the steady-state policy. When an
 * endpoint approaches its storage ceiling the same pass runs again on SHORTER windows,
 * bounded per table by `pressureFloorDays` — see {@link RetentionOptions.pressure} and
 * `storagePressure.ts`, which is the only caller that passes one.
 */
import { buildDatabase, databaseForConnection, type Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { SWEPT_TABLES, type SweptConnection } from './sweptTables';
import { runPurgeBatch } from './boundedPurge';
import { purgeExpiredMemories } from '../memory/purgeExpiredMemories';
import { EXECUTION_PAYLOAD_RETENTION_DAYS, redactStaleExecutionPayloads } from '../runtime/executionPayloadRetention';
import { COLUMN_RETENTION, runColumnRetention } from './columnRetention';
import { DAY_MS } from '../../domain/shared/time';
import { runReplayRetention } from '../replay/replayRetention';
import { runPlanHistoryRetention } from './planHistoryRetention';
import { runSoftDeletePurge } from './softDeletePurge';
import { runSessionAgentRunRetention } from './sessionAgentRunRetention';

const cutoff = (now: number, days: number) => new Date(now - days * DAY_MS);

interface RetentionOptions {
  /**
   * How hard to compress every window, 0 = the declared policy and 1 = each table's
   * own `pressureFloorDays`. Interpolated linearly, so the tables with the most room
   * between window and floor give up the most days first, and a table that declares no
   * floor gives up none at all.
   *
   * Passed ONLY by the storage-pressure sweep. The daily tick leaves it undefined,
   * which is not the same as passing 0: `applyPressure` is then never consulted at all,
   * so the ordinary purge cannot be affected by a bug in the compression arithmetic.
   */
  pressure?: number;
}

/**
 * A window shortened for storage pressure: interpolated from `days` toward `floorDays`,
 * never below the floor and never below one day. No floor = not compressible, and no
 * pressure = the declared window untouched.
 *
 * ONE interpolation for every kind of window — a row purge and a payload redaction are
 * both "keep N days", and two copies of this arithmetic would be two chances for a
 * floor to be honoured in one and not the other.
 */
export function compressDays(days: number, floorDays: number | undefined, pressure: number | undefined): number {
  if (pressure == null || floorDays == null) return days;
  const clamped = Math.min(1, Math.max(0, pressure));
  const floor = Math.min(floorDays, days);
  return Math.max(1, Math.round(days - (days - floor) * clamped));
}

/** The row-level window a table is purged on at this pressure level. */
export function compressedWindow(table: { retentionDays: number; pressureFloorDays?: number }, pressure: number | undefined): number {
  return compressDays(table.retentionDays, table.pressureFloorDays, pressure);
}

/**
 * Delete expired rows from every unbounded log table. Best-effort per table — a
 * failure on one is logged and does not block the others. `now` is injectable for
 * tests; defaults to the cron's wall clock.
 */
export async function runRetentionPurge(
  env: Env,
  now: number = Date.now(),
  db: Db = buildDatabase(env),
  options: RetentionOptions = {},
): Promise<void> {
  const dbFor = (connection: SweptConnection): Db => databaseForConnection(env, connection, db);
  const windowFor = (table: { retentionDays: number; pressureFloorDays?: number }) => compressedWindow(table, options.pressure);

  const report = (name: string, err: unknown) =>
    reportCaughtError(err, { source: "application/maintenance/retentionPurge.ts", operation: "runRetentionPurge", context: { logMessage: `purge ${name} failed`, details: err } });

  // ONE target per endpoint for the row purges: every bounded DELETE on that endpoint goes
  // out in a single batched round trip (runPurgeBatch), instead of one trip per relation.
  // Per-table isolation survives — a failed batch is retried table by table.
  const purgeBatch = (connection: SweptConnection) => ({
    name: `purge@${connection}`,
    run: () => runPurgeBatch(
      dbFor(connection),
      SWEPT_TABLES
        .filter((table) => table.connections.includes(connection))
        .map((table) => ({ name: `${table.relation}@${connection}`, statement: table.purge(dbFor(connection), cutoff(now, windowFor(table))) })),
      report,
    ),
  });

  const targets: Array<{ name: string; run: () => Promise<unknown> }> = [
    // Grain-level retention, FIRST — and the order is load-bearing, not tidiness. A
    // rollup folds a row into a summary and then deletes it; a purge deletes it
    // outright. Both claim rows past their window, so whichever runs first decides
    // whether that history survives as a tally or not at all. Running the purge first
    // would silently drop every row that was already past `retentionDays` when the
    // rollup was introduced — which on `tool_audit_events` was the oldest third of the
    // relation, exactly the backlog the fold exists to preserve.
    ...SWEPT_TABLES.flatMap((table) => (table.rollup
      ? table.connections.map((connection) => ({
        name: `${table.relation}.rollup@${connection}`,
        run: () => table.rollup!.run(dbFor(connection), cutoff(now, table.rollup!.afterDays)),
      }))
      : [])),
    // Every (table, endpoint) pair: a relation that exists on both databases is purged
    // on both, or the copy on the endpoint that lost its writer is never swept.
    purgeBatch('primary'),
    purgeBatch('transactional'),
    // Column-level retention, on its own shorter window. Runs AFTER every purge so it
    // never rewrites a row that was about to be deleted anyway.
    ...SWEPT_TABLES.flatMap((table) => (table.redact
      ? table.connections.map((connection) => ({
        name: `${table.relation}.payload@${connection}`,
        run: () => table.redact!.run(dbFor(connection), cutoff(now, compressDays(table.redact!.afterDays, table.redact!.pressureFloorDays, options.pressure))),
      }))
      : [])),
    // Lapsed agent memories (0371). NOT an age-based purge like the rest, and
    // deliberately NOT in SWEPT_TABLES: a fact expires when its own author said it
    // would, so the policy lives on the row, this only reclaims what recall already
    // stopped returning, and the relations behind it are domain data no maintenance
    // sweep may rewrite.
    { name: 'expired_memories', run: () => purgeExpiredMemories(env, db) },
    // The anonymous visitor journey (1111) used to be declared HERE, outside the
    // registry, on the reasoning that `activity_log` is the audit trail and the registry
    // "may neither purge wholesale nor rewrite" it. Half of that was right and the half
    // that was wrong cost the endpoint dearly: the standalone target was handed the
    // PRIMARY `db` while every row is written through `activityDatabase()` to the
    // operational sibling, so the only policy this table has deleted nothing, on the
    // endpoint that was actually filling up — and no vacuum ever followed the deletes it
    // was supposed to be making. It is now a registry entry with a predicate-scoped
    // `purge` and `reclaimable: false`: swept and vacuumed on BOTH endpoints, never
    // rewritten, and no longer able to point at the wrong database.
    // The dispatch payload on old runs. The OTHER kind of non-registry policy: column-level
    // on domain data. `executions` is business data with twelve cascading children and
    // live writers, so the sweep may neither delete from it nor rewrite it — but one
    // column on it was 29 MB that no reader of a 30-day-old run can reach.
    // Insights recordings (PRD 33 D3): a PER-SITE window (30 days unless the site raised
    // it, at most 90), so it cannot be one registry row. Deletes the rows and sweeps the
    // R2 day-prefixes that hold their bytes, then stale live presence. The registry's
    // `replay_recordings` entry is only the 90-day backstop and the vacuum.
    { name: 'replay_recordings', run: () => runReplayRetention(env, db, new Date(now)) },
    // Tenant HISTORY on the tenant's PLAN window (`historyRetentionDays`): chat messages and
    // canvas events joined to their parent's tenant, plus recordings. Not a registry entry for
    // the same reason the replay pass is not: the window is per tenant, not per table. Steps
    // stay telemetry (30 d, registry). Runs on the declared policy only, never compressed:
    // a plan window is something the tenant was promised, so storage pressure may not shorten it.
    { name: 'plan_history', run: () => runPlanHistoryRetention(env, new Date(now), report, db) },
    // Soft-deleted chats and canvas sessions, hard-purged after their grace period. Core only
    // (both relations live there); the storage measurer already stopped counting them.
    { name: 'soft_deleted', run: () => runSoftDeletePurge(dbFor('primary'), new Date(now), report) },
    // AFTER soft_deleted: the agent runs of the sessions it has just removed go in the same pass.
    { name: 'session_agent_runs', run: () => runSessionAgentRunRetention(dbFor('primary'), new Date(now), report) },
    // Domain-table column/surplus retention (canvas command bodies,
    // surplus snapshots). Core only: none of these relations has a transactional copy.
    ...COLUMN_RETENTION.map((entry) => ({
      name: entry.name,
      run: () => runColumnRetention(db, entry, cutoff(now, entry.afterDays)),
    })),
    {
      name: 'execution_payloads',
      run: () => redactStaleExecutionPayloads(db, cutoff(now, EXECUTION_PAYLOAD_RETENTION_DAYS)),
    },
  ];

  for (const t of targets) {
    try {
      await t.run();
    } catch (err) {
      report(t.name, err);
    }
  }
}
