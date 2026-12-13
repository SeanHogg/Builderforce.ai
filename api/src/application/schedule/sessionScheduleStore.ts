/**
 * The session schedule's storage — the five `creation_sessions` columns added by 1405.
 *
 * Reads and writes only; the policy is `sessionSchedule.ts` (the model) and
 * `scheduledSessionRun.ts` (a run). Every write is tenant-scoped.
 */
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { approvalIntact, parseGrantApproval, type GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionObjects, creationSessions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { OBJECT_SCHEDULES_MAX, nextDue, objectSchedulesOf, type ObjectSchedule } from './objectSchedules';
import { approvedObjectSchedules, isObjectApproved, objectsFingerprint, readApprovedObjects, staleApprovalIds, unapprovedObjectSchedules, type ApprovedObjects } from './approvedObjectSchedules';
import { DEFAULT_SESSION_SCHEDULE, nextScheduledRun, readSessionSchedule, type SessionSchedule } from './sessionSchedule';
import type { ScheduledRunRecord, ScheduledSessionFacts } from './scheduledSessionRun';

/** One object that runs on its own, as the settings list shows it. */
export interface ObjectScheduleView {
  objectId: string;
  title: string;
  schedule: SessionSchedule;
  nextRunAt: string | null;
  /** The owner approved this card, as it is now, to run as them. */
  approved: boolean;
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
  /** A stamp of the listed object schedules; the owner's save carries it back so only what was shown is approved (409 `objects_changed` otherwise). */
  objectsFingerprint: string;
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
 * The enabled object schedules of one session (empty, reported, when they cannot be read), read in the session schedule's zone. Not cached: one bounded, indexed read
 * per alarm wake (every 15 minutes at the soonest) or settings open, whose answer a board edit would otherwise have to
 * invalidate from every write path.
 */
export const loadObjectSchedules = async (db: Db, sessionId: string, timezone: string): Promise<ObjectSchedule[]> =>
  (await loadObjectSchedulesPage(db, sessionId, timezone)).objects;

/** The same read, plus whether the RAW rows hit the cap (judged before malformed rows are dropped, so the list may be cut though it parsed short). */
export async function loadObjectSchedulesPage(db: Db, sessionId: string, timezone: string): Promise<{ objects: ObjectSchedule[]; truncated: boolean }> {
  try {
    const rows = await db
      .select({ id: creationSessionObjects.id, content: creationSessionObjects.content })
      .from(creationSessionObjects)
      .where(and(
        eq(creationSessionObjects.sessionId, sessionId),
        sql`${creationSessionObjects.content} -> 'schedule' ->> 'enabled' = 'true'`,
      ))
      // Deterministic, so a list cut at the cap is the same list every read.
      .orderBy(asc(creationSessionObjects.id))
      .limit(OBJECT_SCHEDULES_MAX);
    return { objects: objectSchedulesOf(rows, timezone), truncated: rows.length >= OBJECT_SCHEDULES_MAX };
  } catch (error) {
    // The session's own schedule must not be lost because the objects could not be read: report it and degrade to "no object
    // schedules", so a due session-level run still fires (the objects are read again at the next wake).
    reportCaughtError(error, { source: 'application/schedule/sessionScheduleStore.ts', operation: 'loadObjectSchedules', context: { sessionId } });
    return { objects: [], truncated: false };
  }
}

/**
 * Why a session's object schedules are not (all) running, or null when they are (or there are none). A wake runs only the
 * object schedules the schedule's OWNER approved (`approvedObjectSchedules.ts`) while the alarm is armed. So a stored schedule
 * is inert when: the plan has no scheduled runs (`plan`, judged by the tenant's entitlement); nobody owns the schedule yet
 * (`no_owner`); somebody else owns it, so only they can approve it (`owner`, when the viewer is not that owner); or the viewer
 * IS the owner and has not approved it yet (`pending_approval`: saving the schedule approves what the list shows); or all is
 * approved but no alarm is armed (`not_armed`: saving the schedule arms it).
 */
export type ObjectSchedulesInert = 'plan' | 'owner' | 'no_owner' | 'pending_approval' | 'not_armed';
export function objectSchedulesInertReason(
  row: { scheduleNextRunAt: Date | null; scheduleSetBy?: string | null; scheduleApprovedObjects?: unknown },
  objects: readonly ObjectSchedule[],
  entitled: boolean,
  viewerId: string,
): ObjectSchedulesInert | null {
  if (objects.length === 0) return null;
  const waiting = unapprovedObjectSchedules(objects, readApprovedObjects(row.scheduleApprovedObjects)).length > 0;
  if (!waiting && row.scheduleNextRunAt) return null;
  if (!entitled) return 'plan';
  if (!row.scheduleSetBy) return 'no_owner';
  if (row.scheduleSetBy !== viewerId) return 'owner';
  // The owner, entitled, everything approved — yet no alarm is armed (an arm that failed, or a plan refusal that disarmed it).
  return waiting ? 'pending_approval' : 'not_armed';
}

/** The view's list: each object schedule with its own next fire. */
export function objectScheduleViews(objects: readonly ObjectSchedule[], now: Date, approved: ApprovedObjects = {}): ObjectScheduleView[] {
  return objects.map((entry) => ({
    objectId: entry.objectId,
    title: entry.title,
    schedule: entry.schedule,
    nextRunAt: nextScheduledRun(entry.schedule, now)?.toISOString() ?? null,
    // Whether the owner approved this card as it is now; a pending one does not run until they save the settings.
    approved: isObjectApproved(entry, approved),
  }));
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
  row: { schedule: unknown; scheduleNextRunAt: Date | null; scheduleLastRun: unknown; scheduleGrantApproval?: unknown; scheduleApprovedObjects?: unknown },
  objects: readonly ObjectSchedule[] = [],
  now: Date = new Date(),
): SessionScheduleView {
  return {
    objectsFingerprint: objectsFingerprint(objects),
    schedule: readSessionSchedule(row.schedule),
    nextRunAt: row.scheduleNextRunAt ? row.scheduleNextRunAt.toISOString() : null,
    lastRun: readRecord(row.scheduleLastRun),
    grantApproval: readGrantApproval(row.scheduleGrantApproval),
    objectSchedules: objectScheduleViews(objects, now, readApprovedObjects(row.scheduleApprovedObjects)),
  };
}

/** The zone object schedules are read in: the session schedule's, UTC when it has none. */
export const objectScheduleZone = (schedule: SessionSchedule | null): string => schedule?.timezone ?? DEFAULT_SESSION_SCHEDULE.timezone;

/**
 * Forget approvals of objects that no longer run on their own (deleted, or switched off). Skipped when the read found no object
 * schedules at all: that is also what a failed read degrades to, and an outage must not wipe the owner's approvals. A failed
 * write is reported and costs nothing (the approval of a missing object matches nothing).
 */
async function dropStaleApprovals(db: Db, target: ScheduledSessionTarget, approved: ApprovedObjects, objects: readonly ObjectSchedule[], truncated: boolean): Promise<void> {
  // A list cut at the cap (judged on the raw rows) cannot show which approvals are stale (the missing cards may be the approved ones).
  if (objects.length === 0 || truncated) return;
  const stale = staleApprovalIds(approved, objects);
  if (stale.length === 0) return;
  // Known, accepted race: if the owner re-enables and re-approves a card between the alarm's object read and this prune, the prune
  // can remove that fresh approval. Fail-safe: the card waits for re-approval and never runs unapproved.
  try {
    // Atomic key removal (jsonb `-`): an owner's save landing between the read and this write keeps its other approvals.
    const keys = sql.join(stale.map((id) => sql`${id}`), sql`, `);
    await db.update(creationSessions)
      .set({ scheduleApprovedObjects: sql`${creationSessions.scheduleApprovedObjects} - ARRAY[${keys}]::text[]` })
      .where(scopedToTenant(creationSessions, target.tenantId, eq(creationSessions.id, target.sessionId)));
  } catch (error) {
    reportCaughtError(error, { source: 'application/schedule/sessionScheduleStore.ts', operation: 'dropStaleApprovals', context: { sessionId: target.sessionId } });
  }
}

/** The facts the alarm reads — across tenants by design: the alarm knows only the session id. */
export async function loadScheduledSessionFacts(db: Db, sessionId: string): Promise<ScheduledSessionFacts | null> {
  const [row] = await db
    .select({
      tenantId: creationSessions.tenantId,
      status: creationSessions.status,
      schedule: creationSessions.schedule,
      scheduleSetBy: creationSessions.scheduleSetBy,
      scheduleGrantApproval: creationSessions.scheduleGrantApproval,
      scheduleApprovedObjects: creationSessions.scheduleApprovedObjects,
    })
    .from(creationSessions)
    .where(eq(creationSessions.id, sessionId))
    .limit(1);
  // An archived / deleted board never runs on its own.
  if (!row || row.status !== 'active') return null;
  const schedule = readSessionSchedule(row.schedule);
  // An approval is the OWNER's: one stamped by anybody else (the owner changed since) does not carry over to the run.
  const approval = readGrantApproval(row.scheduleGrantApproval);
  const { objects, truncated } = await loadObjectSchedulesPage(db, sessionId, objectScheduleZone(schedule));
  const approved = readApprovedObjects(row.scheduleApprovedObjects);
  await dropStaleApprovals(db, { tenantId: row.tenantId, sessionId }, approved, objects, truncated);
  return {
    sessionId,
    tenantId: row.tenantId,
    schedule,
    ownerUserId: row.scheduleSetBy ?? null,
    // Only what the owner approved, as they approved it, runs as them; a card anyone else adds or changes stays inert.
    objectSchedules: approvedObjectSchedules(objects, approved),
    grantApproval: approval && approval.approvedBy === row.scheduleSetBy ? approval : null,
  };
}

/**
 * Save the schedule. `grantApproval`: `undefined` leaves the stored approval alone, `null` revokes it, a value replaces it
 * (the caller stamped it from the grants the server reads, never from the client's copy).
 */
export async function saveSessionSchedule(
  db: Db,
  input: { tenantId: number; sessionId: string; schedule: SessionSchedule; setBy: string; grantApproval?: GrantApproval | null; approvedObjects?: ApprovedObjects },
): Promise<void> {
  await db.update(creationSessions)
    .set({
      schedule: input.schedule,
      scheduleSetBy: input.setBy,
      ...(input.grantApproval !== undefined ? { scheduleGrantApproval: input.grantApproval } : {}),
      // The owner's save approves the object schedules their settings listed; absent leaves the stored set alone.
      ...(input.approvedObjects !== undefined ? { scheduleApprovedObjects: input.approvedObjects } : {}),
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

/**
 * What is written onto the row besides the schedule itself: the alarm's next fire (display only), a finished run's record,
 * and the schedule's owner (`setBy`, whose identity, approval and minutes a wake runs under). Absent fields are left alone.
 */
export interface ScheduleStatePatch {
  nextRunAt?: Date | null;
  lastRun?: ScheduledRunRecord;
  setBy?: string;
  /** Replace the object schedules the owner approved (`approvedObjectSchedules.ts`). */
  approvedObjects?: ApprovedObjects;
}

/** THE write of the alarm's state onto the row — one function for "re-armed", "a run finished" and "this person owns the schedule". */
export async function writeScheduleState(db: Db, target: ScheduledSessionTarget, patch: ScheduleStatePatch): Promise<void> {
  await db.update(creationSessions)
    .set({
      ...(patch.nextRunAt !== undefined ? { scheduleNextRunAt: patch.nextRunAt } : {}),
      ...(patch.lastRun !== undefined ? { scheduleLastRun: patch.lastRun } : {}),
      ...(patch.setBy !== undefined ? { scheduleSetBy: patch.setBy } : {}),
      ...(patch.approvedObjects !== undefined ? { scheduleApprovedObjects: patch.approvedObjects } : {}),
    })
    .where(scopedToTenant(creationSessions, target.tenantId, eq(creationSessions.id, target.sessionId)));
}

/**
 * Take ownership of a schedule nobody owns — a compare-and-set, never read-then-write: the update applies only
 * `WHERE schedule_set_by IS NULL`, so two members saving at once cannot both become owner. Returns whoever owns it afterwards
 * (the caller arms only when that is them).
 */
export async function claimScheduleOwner(db: Db, target: ScheduledSessionTarget, userId: string): Promise<string | null> {
  await db.update(creationSessions)
    .set({ scheduleSetBy: userId })
    .where(scopedToTenant(creationSessions, target.tenantId, and(eq(creationSessions.id, target.sessionId), isNull(creationSessions.scheduleSetBy))));
  return readScheduleOwner(db, target);
}

/** The member the schedule runs as (`schedule_set_by`), or null when nobody has saved a schedule on the session. */
export async function readScheduleOwner(db: Db, target: ScheduledSessionTarget): Promise<string | null> {
  const [row] = await db
    .select({ owner: creationSessions.scheduleSetBy })
    .from(creationSessions)
    .where(scopedToTenant(creationSessions, target.tenantId, eq(creationSessions.id, target.sessionId)))
    .limit(1);
  return row?.owner ?? null;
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
