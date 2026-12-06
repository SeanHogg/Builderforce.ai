/**
 * dueSchedules — the ONE source of "which schedule rows are due" and "how a row is
 * re-armed", shared by every time-driven sweep (workflow triggers, reports, QA
 * exploration, ceremonies) and by the cron gate's probe registry.
 *
 * Before this, each sweep wrote its own due-row `select`, its own
 * `lastRunAt`/`nextRunAt` update and its own reaction to a malformed cron string.
 * A schedule kind is now DATA (see `dueScheduleKinds.ts`): its table, its columns,
 * whether an unarmed row counts as due, its per-pass bound and what an unparseable
 * cron does to the row. The mechanism lives here, once:
 *
 *   • {@link selectDue}      — bounded, ordered, ONE statement (no per-row lookups).
 *   • {@link armNextRun}     — a stored cron → its next instant, via the ONE safe wrapper
 *                              (a malformed cron is reported, never thrown).
 *   • {@link rearmSchedule}  — the watermark write, tenant-scoped, one statement per row;
 *                              a row whose cron cannot be parsed is disarmed so it is not
 *                              due again on every pass.
 */
import { and, asc, eq, isNotNull, isNull, lte, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../infrastructure/database/connection';
import { safeNextCronTime } from '../workflow/safeNextCronTime';

export interface DueScheduleKind<T extends PgTable = PgTable> {
  /** The schedule table's name, as the cron gate reports it. */
  name: string;
  table: T;
  id: AnyColumn;
  tenantId: AnyColumn;
  /** The boolean flag that arms the row. */
  enabled: AnyColumn;
  nextRunAt: AnyColumn;
  /**
   * `true`: a NULL `next_run_at` counts as due (a row nobody has armed yet runs on the next pass).
   * `false`: a NULL `next_run_at` is NOT due — it is armed at create/enable time, so an unarmed row
   * is one that was deliberately disarmed.
   */
  unarmedIsDue: boolean;
  /** Extra predicate narrowing the kind (e.g. a trigger's `trigger_type`). */
  where?: SQL;
  /** Rows handled per pass — bounds the work of one tick. */
  limit: number;
  /** Written together with a NULL `next_run_at` when a malformed cron disarms a row whose NULL would otherwise be due. */
  disable: Record<string, unknown>;
  /** A malformed cron: `'disarm'` (NULL next run) or retry after `retryMs`. */
  invalidCron: 'disarm' | { retryMs: number };
  /** A well-formed but unsatisfiable cron (Feb 31): retry after this many ms, or null = disarm. */
  unsatisfiableRetryMs: number | null;
}

/** The outcome of arming: when the row next fires, and whether its cron was malformed. */
export interface ArmedRun {
  nextRunAt: Date | null;
  invalid: boolean;
}

/** The predicate for "this kind's enabled rows whose `next_run_at` has elapsed": ONE definition, read by the sweeps and the indicator count. */
export function dueWhere(kind: DueScheduleKind, now: Date): SQL | undefined {
  const elapsed = kind.unarmedIsDue
    ? or(isNull(kind.nextRunAt), lte(kind.nextRunAt, now))
    : and(isNotNull(kind.nextRunAt), lte(kind.nextRunAt, now));
  return and(eq(kind.enabled, true), elapsed, kind.where);
}

/** The enabled rows of `kind` whose `next_run_at` has elapsed, oldest first, bounded by `kind.limit`. */
export async function selectDue<T extends PgTable>(db: Db, kind: DueScheduleKind<T>, now: Date): Promise<Array<T['$inferSelect']>> {
  const rows = await db
    .select()
    .from(kind.table as PgTable)
    .where(dueWhere(kind, now))
    .orderBy(asc(kind.nextRunAt))
    .limit(kind.limit);
  return rows as Array<T['$inferSelect']>;
}

/** How many of `kind`'s rows are due and the earliest due time (null for an unarmed row that counts as due now). */
export interface DueSummary {
  count: number;
  /** Earliest elapsed `next_run_at`, or null when no row is due or every due row is unarmed. */
  earliest: Date | null;
  /** Earliest `next_run_at` still in the future, or null. */
  nextAt: Date | null;
}

/** A table that holds time-scheduled rows: where to look, which rows are armed, and which of those have elapsed. */
export interface DueSource {
  table: PgTable;
  nextRunAt: AnyColumn;
  /** Rows that will fire at their `next_run_at` (enabled; for a campaign, in its waiting status). */
  armed: SQL | undefined;
  /** Armed rows whose time has elapsed. */
  elapsed: SQL | undefined;
}

/** A schedule kind as a {@link DueSource}. */
export function dueSourceOf(kind: DueScheduleKind, now: Date): DueSource {
  return { table: kind.table as PgTable, nextRunAt: kind.nextRunAt, armed: and(eq(kind.enabled, true), kind.where), elapsed: dueWhere(kind, now) };
}

/** ONE statement per source: the due count, the earliest due time and the next future time. */
export async function summarizeDue(db: Db, source: DueSource, now: Date): Promise<DueSummary> {
  const [row] = await db
    .select({
      count: sql<number>`count(*) filter (where ${source.elapsed})::int`,
      earliest: sql<Date | string | null>`min(${source.nextRunAt}) filter (where ${source.elapsed})`,
      nextAt: sql<Date | string | null>`min(${source.nextRunAt}) filter (where ${source.armed} and ${source.nextRunAt} > ${now})`,
    })
    .from(source.table);
  const asDate = (value: Date | string | null | undefined): Date | null => {
    if (value == null) return null;
    if (value instanceof Date) return value;
    // The driver can return TZ-less Postgres text; these columns are written in UTC.
    const text = String(value).trim();
    const parsed = new Date(/[Zz]$|[+-]\d{2}:?\d{2}$/.test(text) ? text : `${text.replace(' ', 'T')}Z`);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  };
  return { count: Number(row?.count ?? 0), earliest: asDate(row?.earliest), nextAt: asDate(row?.nextAt) };
}

/** Turn a stored cron into its next instant under the kind's policy. Never throws. */
export function armNextRun(
  kind: DueScheduleKind,
  cron: string | null | undefined,
  timezone: string,
  now: Date,
  source: string,
): ArmedRun {
  if (!cron) return { nextRunAt: null, invalid: false };
  const armed = safeNextCronTime(cron, now, timezone, source);
  if ('invalid' in armed) {
    const retry = kind.invalidCron === 'disarm' ? null : new Date(now.getTime() + kind.invalidCron.retryMs);
    return { nextRunAt: retry, invalid: true };
  }
  if (armed.next) return { nextRunAt: armed.next, invalid: false };
  return { nextRunAt: kind.unsatisfiableRetryMs == null ? null : new Date(now.getTime() + kind.unsatisfiableRetryMs), invalid: false };
}

/**
 * Advance a row's watermark: `lastRunAt` = now, `nextRunAt` = the armed instant, `updatedAt` = now,
 * plus `set` (status, cursor, ...). A row left with a NULL next run by a malformed cron also gets the
 * kind's `disable` columns, so a kind where NULL means "due" does not pick it up on every pass.
 */
export async function rearmSchedule(
  db: Db,
  kind: DueScheduleKind,
  row: { id: string | number; tenantId: number },
  input: { now: Date; armed: ArmedRun; set?: Record<string, unknown> },
): Promise<void> {
  const { now, armed, set } = input;
  const values = {
    lastRunAt: now,
    nextRunAt: armed.nextRunAt,
    updatedAt: now,
    ...set,
    ...(armed.invalid && armed.nextRunAt === null ? kind.disable : {}),
  };
  await db
    .update(kind.table)
    .set(values as never)
    .where(and(eq(kind.tenantId, row.tenantId), eq(kind.id, row.id)));
}
