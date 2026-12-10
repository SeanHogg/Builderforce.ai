/**
 * THE schedule model of a Creation Session — when a paid session runs on its own, in the cloud.
 *
 * One model, two forms (convergence decision 2):
 *   - the OBJECT-level form is a canvas card's `data.schedule` ("Run on its own":
 *     `{ enabled, everyMinutes, fromHour, toHour, weekdaysOnly }`, frontend
 *     `canvasNodeAffordances.ts`) — the same shape, authored per card. The runtime scheduler
 *     (`createManifestScheduler`, driven through its `ScheduleHost` port) collects only the app
 *     manifest's `jobs` and its agents' `triggers.cron`, not this form;
 *   - the SESSION-level form is the same shape plus a `timezone` and an optional `cron`, stored
 *     on `creation_sessions.schedule`, and it is what wakes the session in the cloud.
 *
 * Both are lowered to ONE 5-field cron and evaluated by the existing `nextCronTime`
 * (`domain/workflowSchedule.ts`), so there is no second calendar engine. Pure: no I/O.
 */
import { isValidCron, parseCron } from '../../domain/workflowSchedule';
import { safeNextCronTime } from '../workflow/safeNextCronTime';

/** The intervals a schedule may use — the same list the canvas card offers (15-minute floor). */
export const SCHEDULE_INTERVALS = [15, 30, 60, 180, 720, 1440] as const;
export type ScheduleInterval = (typeof SCHEDULE_INTERVALS)[number];

/** The cost floor: no schedule (interval or cron) may fire more often than this. */
export const SCHEDULE_FLOOR_MINUTES = 15;

export interface SessionSchedule {
  enabled: boolean;
  everyMinutes: ScheduleInterval;
  /** Local clock window, `HH:MM` (hour granularity when lowered to cron). Absent = any hour. */
  fromHour?: string;
  toHour?: string;
  weekdaysOnly?: boolean;
  /** A 5-field cron. When set it REPLACES the interval and window. */
  cron?: string;
  /** IANA zone the window and the cron are read in. */
  timezone: string;
}

export const DEFAULT_SESSION_SCHEDULE: SessionSchedule = { enabled: false, everyMinutes: 60, timezone: 'UTC' };

const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isScheduleInterval(value: unknown): value is ScheduleInterval {
  return typeof value === 'number' && (SCHEDULE_INTERVALS as readonly number[]).includes(value);
}

export function isValidTimezone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * A cron respects the floor when no two of its minutes in an hour (including the wrap to the
 * next hour) are closer than {@link SCHEDULE_FLOOR_MINUTES}. Conservative: the wrap is always
 * checked, as if every hour were allowed.
 */
export function cronRespectsFloor(expr: string): boolean {
  if (!isValidCron(expr)) return false;
  const minutes = parseCron(expr).minutes;
  if (minutes.length <= 1) return true;
  for (let i = 1; i < minutes.length; i++) {
    if (minutes[i]! - minutes[i - 1]! < SCHEDULE_FLOOR_MINUTES) return false;
  }
  return 60 - minutes[minutes.length - 1]! + minutes[0]! >= SCHEDULE_FLOOR_MINUTES;
}

/**
 * The stored schedule, defaulted rather than trusted — a jsonb column can hold anything a past
 * writer put there. An invalid cron or zone is dropped (the interval / UTC stand in).
 */
export function readSessionSchedule(raw: unknown): SessionSchedule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  return {
    enabled: row.enabled === true,
    everyMinutes: isScheduleInterval(row.everyMinutes) ? row.everyMinutes : DEFAULT_SESSION_SCHEDULE.everyMinutes,
    ...(typeof row.fromHour === 'string' && HH_MM.test(row.fromHour) ? { fromHour: row.fromHour } : {}),
    ...(typeof row.toHour === 'string' && HH_MM.test(row.toHour) ? { toHour: row.toHour } : {}),
    ...(row.weekdaysOnly === true ? { weekdaysOnly: true } : {}),
    ...(typeof row.cron === 'string' && cronRespectsFloor(row.cron.trim()) ? { cron: row.cron.trim() } : {}),
    timezone: isValidTimezone(row.timezone) ? row.timezone : DEFAULT_SESSION_SCHEDULE.timezone,
  };
}

/** Why a schedule a person submitted cannot be saved, or null. */
export type ScheduleProblem = 'invalid_cron' | 'cron_below_floor' | 'invalid_timezone' | 'invalid_window';

export function scheduleProblem(schedule: SessionSchedule): ScheduleProblem | null {
  if (!isValidTimezone(schedule.timezone)) return 'invalid_timezone';
  if (schedule.cron !== undefined) {
    if (!isValidCron(schedule.cron)) return 'invalid_cron';
    if (!cronRespectsFloor(schedule.cron)) return 'cron_below_floor';
  }
  for (const edge of [schedule.fromHour, schedule.toHour]) {
    if (edge !== undefined && !HH_MM.test(edge)) return 'invalid_window';
  }
  return null;
}

const hourOf = (hhmm: string): number => Number(hhmm.slice(0, 2));

/**
 * The hours a window allows, in order from its start. `toHour` is exclusive on the hour
 * (`09:00`–`17:00` is 9..16) and inclusive when it names minutes (`17:30` keeps 17). A window
 * whose end is before its start wraps midnight.
 */
function windowHours(fromHour?: string, toHour?: string): number[] {
  const start = fromHour ? hourOf(fromHour) : 0;
  if (!toHour) return Array.from({ length: 24 - start }, (_, i) => start + i);
  const endExclusive = (hourOf(toHour) + (toHour.endsWith(':00') ? 0 : 1)) % 24;
  const count = ((endExclusive - start + 24) % 24) || 24;
  return Array.from({ length: count }, (_, i) => (start + i) % 24);
}

/**
 * Lower a schedule to ONE 5-field cron (the form `nextCronTime` evaluates). An explicit cron
 * wins; otherwise the interval within the window:
 *   15 / 30   → every n minutes in each window hour
 *   60        → on the hour, each window hour
 *   180 / 720 → on the hour, every 3rd / 12th window hour from the window's start
 *   1440      → once a day, at the window's first hour
 */
export function scheduleCron(schedule: Pick<SessionSchedule, 'everyMinutes' | 'fromHour' | 'toHour' | 'weekdaysOnly' | 'cron'>): string {
  if (schedule.cron) return schedule.cron;
  const hours = windowHours(schedule.fromHour, schedule.toHour);
  const stepHours = schedule.everyMinutes >= 60 ? schedule.everyMinutes / 60 : 1;
  const picked = stepHours >= 24 ? hours.slice(0, 1) : hours.filter((_, i) => i % stepHours === 0);
  const minute = schedule.everyMinutes < 60 ? `*/${schedule.everyMinutes}` : '0';
  const hourField = picked.length === 24 ? '*' : [...picked].sort((a, b) => a - b).join(',');
  const dow = schedule.weekdaysOnly ? '1-5' : '*';
  return `${minute} ${hourField} * * ${dow}`;
}

/** The next instant strictly after `after` the schedule fires, or null when it is off (or its cron cannot be read). */
export function nextScheduledRun(schedule: SessionSchedule | null, after: Date): Date | null {
  if (!schedule?.enabled) return null;
  const next = safeNextCronTime(scheduleCron(schedule), after, schedule.timezone, 'application/schedule/sessionSchedule.ts');
  return 'invalid' in next ? null : next.next;
}
