/**
 * The session schedule's storage — the five `creation_sessions` columns added by 1405.
 *
 * Reads and writes only; the policy is `sessionSchedule.ts` (the model) and
 * `scheduledSessionRun.ts` (a run). Every write is tenant-scoped.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { readSessionSchedule, type SessionSchedule } from './sessionSchedule';
import type { ScheduledRunRecord, ScheduledSessionFacts } from './scheduledSessionRun';

/** What the settings UI shows: the schedule, when it fires next, and how the last run went. */
export interface SessionScheduleView {
  schedule: SessionSchedule | null;
  nextRunAt: string | null;
  lastRun: ScheduledRunRecord | null;
}

const readRecord = (raw: unknown): ScheduledRunRecord | null =>
  raw && typeof raw === 'object' && !Array.isArray(raw) && typeof (raw as { runId?: unknown }).runId === 'string'
    ? (raw as ScheduledRunRecord)
    : null;

export function sessionScheduleView(row: { schedule: unknown; scheduleNextRunAt: Date | null; scheduleLastRun: unknown }): SessionScheduleView {
  return {
    schedule: readSessionSchedule(row.schedule),
    nextRunAt: row.scheduleNextRunAt ? row.scheduleNextRunAt.toISOString() : null,
    lastRun: readRecord(row.scheduleLastRun),
  };
}

/** The facts the alarm reads — across tenants by design: the alarm knows only the session id. */
export async function loadScheduledSessionFacts(db: Db, sessionId: string): Promise<ScheduledSessionFacts | null> {
  const [row] = await db
    .select({
      tenantId: creationSessions.tenantId,
      status: creationSessions.status,
      schedule: creationSessions.schedule,
      scheduleSetBy: creationSessions.scheduleSetBy,
    })
    .from(creationSessions)
    .where(eq(creationSessions.id, sessionId))
    .limit(1);
  // An archived / deleted board never runs on its own.
  if (!row || row.status !== 'active') return null;
  return { sessionId, tenantId: row.tenantId, schedule: readSessionSchedule(row.schedule), ownerUserId: row.scheduleSetBy ?? null };
}

export async function saveSessionSchedule(
  db: Db,
  input: { tenantId: number; sessionId: string; schedule: SessionSchedule; setBy: string },
): Promise<void> {
  await db.update(creationSessions)
    .set({ schedule: input.schedule, scheduleSetBy: input.setBy })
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

/** Mirror the alarm's next fire onto the row (display only). */
export async function writeScheduleNextRun(db: Db, target: ScheduledSessionTarget, nextRunAt: Date | null): Promise<void> {
  await db.update(creationSessions)
    .set({ scheduleNextRunAt: nextRunAt })
    .where(scopedToTenant(creationSessions, target.tenantId, eq(creationSessions.id, target.sessionId)));
}

export async function writeScheduledRunRecord(db: Db, target: ScheduledSessionTarget, record: ScheduledRunRecord, nextRunAt: Date | null): Promise<void> {
  await db.update(creationSessions)
    .set({ scheduleLastRun: record, scheduleNextRunAt: nextRunAt })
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
