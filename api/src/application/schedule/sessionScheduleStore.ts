/**
 * The session schedule's storage — the five `creation_sessions` columns added by 1405.
 *
 * Reads and writes only; the policy is `sessionSchedule.ts` (the model) and
 * `scheduledSessionRun.ts` (a run). Every write is tenant-scoped.
 */
import { and, eq, sql } from 'drizzle-orm';
import { approvalIntact, parseGrantApproval, type GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionObjects, creationSessions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { OBJECT_SCHEDULES_MAX, nextDue, objectSchedulesOf, type ObjectSchedule } from './objectSchedules';
import { DEFAULT_SESSION_SCHEDULE, nextScheduledRun, readSessionSchedule, type SessionSchedule } from './sessionSchedule';
import type { ScheduledRunRecord, ScheduledSessionFacts } from './scheduledSessionRun';

/** One object that runs on its own, as the settings list shows it. */
export interface ObjectScheduleView {
  objectId: string;
  title: string;
  schedule: SessionSchedule;
  nextRunAt: string | null;
}

/** What the settings UI shows: the schedule, when it fires next, and how the last run went. */
export interface SessionScheduleView {
  schedule: SessionSchedule | null;
  nextRunAt: string | null;
  lastRun: ScheduledRunRecord | null;
  /** The grant set the owner pre-approved for unattended runs, when it is intact (WC-G020). */
  grantApproval: GrantApproval | null;
  /** The objects with their own enabled schedule, folded into this session's one alarm (WC-G023). */
  objectSchedules: ObjectScheduleView[];
}

/**
 * The stored approval, or null when absent, unreadable or no longer matching its own fingerprint — a jsonb column can hold
 * anything a past writer put there, and an approval that fails its stamp must never widen what a run accepts.
 */
export function readGrantApproval(raw: unknown): GrantApproval | null {
  const approval = parseGrantApproval(raw);
  return approval && approvalIntact(approval) ? approval : null;
}

/**
 * The enabled object schedules of one session, read in the session schedule's zone. Not cached: one bounded, indexed read
 * per alarm wake (every 15 minutes at the soonest) or settings open, whose answer a board edit would otherwise have to
 * invalidate from every write path.
 */
export async function loadObjectSchedules(db: Db, sessionId: string, timezone: string): Promise<ObjectSchedule[]> {
  try {
    const rows = await db
      .select({ id: creationSessionObjects.id, content: creationSessionObjects.content })
      .from(creationSessionObjects)
      .where(and(
        eq(creationSessionObjects.sessionId, sessionId),
        sql`${creationSessionObjects.content} -> 'schedule' ->> 'enabled' = 'true'`,
      ))
      .limit(OBJECT_SCHEDULES_MAX);
    return objectSchedulesOf(rows, timezone);
  } catch (error) {
    // The alarm must not lose the session's own schedule because the objects could not be read: say so, and let the caller decide.
    throw new Error(`could not read the session's object schedules: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** The view's list: each object schedule with its own next fire. */
export function objectScheduleViews(objects: readonly ObjectSchedule[], now: Date): ObjectScheduleView[] {
  return objects.map((entry) => ({ ...entry, nextRunAt: nextScheduledRun(entry.schedule, now)?.toISOString() ?? null }));
}

/** The soonest wake across everything the session runs, from what is stored (for the settings answer). */
export function nextWake(schedule: SessionSchedule | null, objects: readonly ObjectSchedule[], now: Date): Date | null {
  return nextDue({ session: schedule, objects }, now)?.at ?? null;
}

const readRecord = (raw: unknown): ScheduledRunRecord | null =>
  raw && typeof raw === 'object' && !Array.isArray(raw) && typeof (raw as { runId?: unknown }).runId === 'string'
    ? (raw as ScheduledRunRecord)
    : null;

export function sessionScheduleView(
  row: { schedule: unknown; scheduleNextRunAt: Date | null; scheduleLastRun: unknown; scheduleGrantApproval?: unknown },
  objects: readonly ObjectSchedule[] = [],
  now: Date = new Date(),
): SessionScheduleView {
  return {
    schedule: readSessionSchedule(row.schedule),
    nextRunAt: row.scheduleNextRunAt ? row.scheduleNextRunAt.toISOString() : null,
    lastRun: readRecord(row.scheduleLastRun),
    grantApproval: readGrantApproval(row.scheduleGrantApproval),
    objectSchedules: objectScheduleViews(objects, now),
  };
}

/** The zone object schedules are read in: the session schedule's, UTC when it has none. */
export const objectScheduleZone = (schedule: SessionSchedule | null): string => schedule?.timezone ?? DEFAULT_SESSION_SCHEDULE.timezone;

/** The facts the alarm reads — across tenants by design: the alarm knows only the session id. */
export async function loadScheduledSessionFacts(db: Db, sessionId: string): Promise<ScheduledSessionFacts | null> {
  const [row] = await db
    .select({
      tenantId: creationSessions.tenantId,
      status: creationSessions.status,
      schedule: creationSessions.schedule,
      scheduleSetBy: creationSessions.scheduleSetBy,
      scheduleGrantApproval: creationSessions.scheduleGrantApproval,
    })
    .from(creationSessions)
    .where(eq(creationSessions.id, sessionId))
    .limit(1);
  // An archived / deleted board never runs on its own.
  if (!row || row.status !== 'active') return null;
  const schedule = readSessionSchedule(row.schedule);
  return {
    sessionId,
    tenantId: row.tenantId,
    schedule,
    ownerUserId: row.scheduleSetBy ?? null,
    objectSchedules: await loadObjectSchedules(db, sessionId, objectScheduleZone(schedule)),
    grantApproval: readGrantApproval(row.scheduleGrantApproval),
  };
}

/**
 * Save the schedule. `grantApproval`: `undefined` leaves the stored approval alone, `null` revokes it, a value replaces it
 * (the caller stamped it from the grants the server reads, never from the client's copy).
 */
export async function saveSessionSchedule(
  db: Db,
  input: { tenantId: number; sessionId: string; schedule: SessionSchedule; setBy: string; grantApproval?: GrantApproval | null },
): Promise<void> {
  await db.update(creationSessions)
    .set({
      schedule: input.schedule,
      scheduleSetBy: input.setBy,
      ...(input.grantApproval !== undefined ? { scheduleGrantApproval: input.grantApproval } : {}),
    })
    .where(scopedToTenant(creationSessions, input.tenantId, eq(creationSessions.id, input.sessionId)));
}

/**
 * Which row a write lands on: the session id AND the tenant the alarm read off that row
 * (`loadScheduledSessionFacts`), so every write stays tenant-scoped.
 */
export interface ScheduledSessionTarget {
  tenantId: number;
  sessionId: string;
}

/** What the alarm mirrors onto the row: the next fire (display only) and, after a run, its record. Absent fields are left alone. */
export interface ScheduleStatePatch {
  nextRunAt?: Date | null;
  lastRun?: ScheduledRunRecord;
}

/** THE write of the alarm's state onto the row — one function for "re-armed" and "a run finished". */
export async function writeScheduleState(db: Db, target: ScheduledSessionTarget, patch: ScheduleStatePatch): Promise<void> {
  await db.update(creationSessions)
    .set({
      ...(patch.nextRunAt !== undefined ? { scheduleNextRunAt: patch.nextRunAt } : {}),
      ...(patch.lastRun !== undefined ? { scheduleLastRun: patch.lastRun } : {}),
    })
    .where(scopedToTenant(creationSessions, target.tenantId, eq(creationSessions.id, target.sessionId)));
}

/**
 * The runtime scheduler's CURSORS — each trigger's last fire (ms since the epoch), keyed as the
 * scheduler keys them (`bfwc.schedule.[scope, trigger, digest]`). The cloud schedule host
 * (frontend `lib/runTarget/cloudScheduleHost.ts`) loads them before `runDue()` and saves them
 * after: a headless container starts with empty storage, so they are kept on the row.
 */
export type ScheduleCursors = Record<string, number>;

/** At most this many cursors are kept per session (one per trigger of the app's manifest). */
export const SCHEDULE_CURSORS_MAX = 256;
/** A cursor key's longest form. */
export const SCHEDULE_CURSOR_KEY_MAX = 512;

/** The stored cursors, keeping only well-formed entries (the column is free-form jsonb). */
export function readScheduleCursors(raw: unknown): ScheduleCursors {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const cursors: ScheduleCursors = {};
  for (const [key, ms] of Object.entries(raw as Record<string, unknown>)) {
    if (key.length <= SCHEDULE_CURSOR_KEY_MAX && typeof ms === 'number' && Number.isSafeInteger(ms) && ms >= 0) cursors[key] = ms;
  }
  return cursors;
}

/** Replace the session's cursors (the host saves every trigger it holds, so a removed trigger's cursor lapses). */
export async function saveScheduleCursors(db: Db, target: ScheduledSessionTarget, cursors: ScheduleCursors): Promise<void> {
  await db.update(creationSessions)
    .set({ scheduleCursors: cursors })
    .where(scopedToTenant(creationSessions, target.tenantId, eq(creationSessions.id, target.sessionId)));
}
