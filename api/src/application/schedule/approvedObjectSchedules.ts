/**
 * The object schedules the schedule's OWNER approved to run as them (WC-G023).
 *
 * A wake runs under the owner's identity, grant approval and container minutes. A canvas object's own "Run on its own" is
 * written by whoever may edit the board — or by an agent tool — so a stored schedule is not, by itself, the owner's say-so.
 * The owner approves object schedules the way they approve grants (`grantApproval`): an approved set is kept with the
 * schedule, `{ objectId: fingerprint of what the owner saw }`, and a wake runs only the object schedules whose CURRENT
 * fingerprint matches. The fingerprint covers the cadence AND what the card runs (its agent reference, name, title and brief:
 * the fields `resolveDueObjects` reads), so a new card, a changed cadence or a rewritten card stays inert until approved.
 *
 * ONLY the owner saving the schedule settings approves (`approveAllObjects`, against the `objectsFingerprint` the settings
 * were shown). A board save — the owner's own included — never approves: it may arm the alarm and claim ownership, and the
 * approvals already given simply keep applying while their fingerprint still matches. Pure: no I/O.
 */
import type { ObjectSchedule } from './objectSchedules';
import type { SessionSchedule } from './sessionSchedule';

/** `{ objectId: fingerprint }` — what the owner approved. */
export type ApprovedObjects = Record<string, string>;

/** What one object schedule is approved as: its cadence and what the card runs. The zone and `cron` are not part of an object schedule's shape. */
export const objectScheduleFingerprint = (schedule: SessionSchedule, runKey = ''): string =>
  JSON.stringify([schedule.everyMinutes, schedule.fromHour ?? null, schedule.toHour ?? null, schedule.weekdaysOnly === true, runKey]);

const fingerprintOf = (entry: ObjectSchedule): string => objectScheduleFingerprint(entry.schedule, entry.runKey);

/** The stored set, keeping only well-formed entries (the column is free-form jsonb). */
export function readApprovedObjects(raw: unknown): ApprovedObjects {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const approved: ApprovedObjects = {};
  for (const [id, fingerprint] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof fingerprint === 'string' && fingerprint) approved[id] = fingerprint;
  }
  return approved;
}

/** Whether the owner approved THIS object as it is NOW. */
export const isObjectApproved = (entry: ObjectSchedule, approved: ApprovedObjects): boolean => approved[entry.objectId] === fingerprintOf(entry);

/** The object schedules a wake may run: the approved ones, as they are now. */
export const approvedObjectSchedules = (objects: readonly ObjectSchedule[], approved: ApprovedObjects): ObjectSchedule[] =>
  objects.filter((entry) => isObjectApproved(entry, approved));

/** The object schedules still waiting for the owner. */
export const unapprovedObjectSchedules = (objects: readonly ObjectSchedule[], approved: ApprovedObjects): ObjectSchedule[] =>
  objects.filter((entry) => !isObjectApproved(entry, approved));

/** The ids approved but no longer running on their own: what a prune removes (and only these). */
export function staleApprovalIds(approved: ApprovedObjects, objects: readonly ObjectSchedule[]): string[] {
  const present = new Set(objects.map((entry) => entry.objectId));
  return Object.keys(approved).filter((id) => !present.has(id));
}

/** The owner approving every object schedule they are shown (their save of the session schedule): the set is exactly these. */
export function approveAllObjects(objects: readonly ObjectSchedule[]): ApprovedObjects {
  return Object.fromEntries(objects.map((entry) => [entry.objectId, fingerprintOf(entry)]));
}

/**
 * One stamp of the object schedules a settings screen LISTS (their ids and fingerprints, order-insensitive): the owner's save
 * carries it back, and the server approves only if the list is still what was shown — a card added after the owner opened the
 * settings is not approved in passing. Two 32-bit FNV-1a passes, 16 hex.
 */
export function objectsFingerprint(objects: readonly ObjectSchedule[]): string {
  const text = JSON.stringify(objects.map((entry) => [entry.objectId, fingerprintOf(entry)]).sort((a, b) => a[0]!.localeCompare(b[0]!)));
  const pass = (seed: number): string => {
    let hash = seed;
    for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619) >>> 0;
    return hash.toString(16).padStart(8, '0');
  };
  return pass(2166136261) + pass(0x9e3779b1);
}
