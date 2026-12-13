/**
 * PER-OBJECT schedules folded into the session's ONE clock (WC-G023).
 *
 * A canvas card's own "Run on its own" (`node.data.schedule`, frontend `canvasNodeAffordances.ts`) is saved on the object's
 * `content`. It used to be saved and never run. Now the session's single alarm (`SessionScheduleDO`) serves every clock of
 * the session: this module computes, across the session-level schedule AND every enabled object schedule, WHEN the alarm
 * wakes next and WHICH of them are due at that wake. No second alarm, no platform cron; each form lowers to the same cron
 * through `scheduleCron` / `nextScheduledRun`, so there is one calendar engine.
 *
 * An object schedule carries no zone of its own; it is read in the session schedule's zone (UTC when the session has none).
 * Pure: no I/O. The rows are read by `sessionScheduleStore.ts`.
 */
import { asJsonObject } from '../../domain/shared/json';
import { nextScheduledRun, readSessionSchedule, type SessionSchedule } from './sessionSchedule';

/** At most this many object schedules are folded in per session — a bound on the alarm's read, not a product limit. */
export const OBJECT_SCHEDULES_MAX = 200;

export interface ObjectSchedule {
  objectId: string;
  /** The card's title, for the settings list. */
  title: string;
  schedule: SessionSchedule;
  /**
   * A stable reading of the card fields that decide WHAT a wake runs (agent-workforce `dueObjects.ts`): the agent reference
   * and name, the title, and the brief. The owner's approval is taken of cadence AND this, so a rewrite of the card
   * (a different agent, a new instruction) is not covered by an approval given for the old one.
   */
  runKey?: string;
}

const trimmed = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** The fields `resolveDueObjects` / `dueRequestOf` read off a card to pick the agent and its request. */
export const runKeyOf = (card: Record<string, unknown>): string =>
  JSON.stringify([card.agentRef, card.agentName, card.title, card.description, card.brief].map(trimmed));

/** The enabled schedule on one object's `content`, or null (absent, off, or unreadable). */
export function readObjectSchedule(objectId: string, content: unknown, timezone: string): ObjectSchedule | null {
  const card = asJsonObject(content);
  const raw = asJsonObject(card?.schedule);
  if (!card || !raw || raw.enabled !== true) return null;
  // An object schedule is interval + window only: a `cron` on it is not part of its shape and is ignored.
  const schedule = readSessionSchedule({ ...raw, cron: undefined, timezone });
  if (!schedule?.enabled) return null;
  const title = typeof card.title === 'string' && card.title.trim() ? card.title.trim().slice(0, 80) : objectId;
  return { objectId, title, schedule, runKey: runKeyOf(card) };
}

/** A board object as the schedule readers see it: `content` is optional, exactly as on `GraphObjectInput`. */
export type ScheduledObject = { id: string; content?: unknown };

export function objectSchedulesOf(rows: readonly ScheduledObject[], timezone: string): ObjectSchedule[] {
  const found: ObjectSchedule[] = [];
  for (const row of rows) {
    const read = readObjectSchedule(row.id, row.content, timezone);
    if (read) found.push(read);
    if (found.length >= OBJECT_SCHEDULES_MAX) break;
  }
  return found;
}

/** A stable reading of which objects run on their own and how — to tell whether a board save changed it. */
export const objectScheduleSignature = (rows: readonly ScheduledObject[]): string =>
  JSON.stringify(objectSchedulesOf(rows, 'UTC').map((entry) => [entry.objectId, entry.schedule]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));

/**
 * Whether a board save changed the objects' own schedules AND leaves one enabled — the case that must (re)arm the session's
 * alarm. A schedule switched OFF needs no call: the alarm's next wake finds nothing due and disarms itself.
 */
export function objectSchedulesNeedArming(before: readonly ScheduledObject[], after: readonly ScheduledObject[]): boolean {
  return objectSchedulesOf(after, 'UTC').length > 0 && objectScheduleSignature(before) !== objectScheduleSignature(after);
}

/** Every clock a session has. */
export interface SchedulePlan {
  session: SessionSchedule | null;
  objects: readonly ObjectSchedule[];
}

/** What a wake runs. */
export interface DueNow {
  /** The instant of the wake. */
  at: Date;
  /** The session-level run is due. */
  sessionDue: boolean;
  /** The objects whose own schedule is due. */
  objectIds: string[];
}

/** Which clocks fire exactly at `at` (a minute boundary): the ones whose next fire after the instant before it IS `at`. */
export function dueAt(plan: SchedulePlan, at: Date): DueNow {
  const before = new Date(at.getTime() - 1);
  const fires = (schedule: SessionSchedule | null): boolean => nextScheduledRun(schedule, before)?.getTime() === at.getTime();
  return {
    at,
    sessionDue: fires(plan.session),
    objectIds: plan.objects.filter((entry) => fires(entry.schedule)).map((entry) => entry.objectId),
  };
}

/** The earliest next wake across the session schedule and every object schedule, and what is due at it. Null: nothing is scheduled. */
export function nextDue(plan: SchedulePlan, after: Date): DueNow | null {
  const times = [plan.session, ...plan.objects.map((entry) => entry.schedule)]
    .map((schedule) => nextScheduledRun(schedule, after))
    .filter((next): next is Date => next !== null);
  if (times.length === 0) return null;
  return dueAt(plan, new Date(Math.min(...times.map((time) => time.getTime()))));
}
