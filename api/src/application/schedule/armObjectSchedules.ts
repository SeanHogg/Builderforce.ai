/**
 * After a board save: when it switched an object's own schedule on (or changed one), tell the session's clock
 * (WC-G023) — the same one alarm `armSessionSchedule` arms, which now reads the object schedules too. A save that changed
 * nothing about schedules costs nothing here. Never throws: a board save must not fail because its alarm could not arm;
 * the failure is reported, and the next schedule save or arming repairs it.
 *
 * WHO MAY ARM, AND WHAT RUNS. The alarm runs under the schedule OWNER's identity, grant approval and container minutes, so
 * two things are decided here and in the store:
 *   - a board save arms only for a person who may spend them: the saver must hold the session `runner` role and be entitled
 *     to `scheduledRuns` (the session-schedule save's own checks). A session with no owner takes the qualifying saver as owner
 *     through a compare-and-set (`claimScheduleOwner`, `WHERE schedule_set_by IS NULL`), then arms only if that saver won; no
 *     grant approval exists yet, so a run that needs grants declines as "needs re-approval". Saves coalesced into one
 *     snapshot (the sync path) are all candidates; the owner is preferred, else the first who qualifies.
 *   - a wake runs only the object schedules the OWNER approved (`approvedObjectSchedules.ts`), and a board save NEVER approves
 *     one — the owner's own new card included. A card added or changed, by anyone, stays stored but inert (the schedule view
 *     says "pending approval") until the owner saves the session schedule settings, which lists and approves them.
 * A board write with no person behind it arms nothing, and — because it is not the owner's say-so — is never approved:
 * the agent canvas-tool route requires a named agent, so an agent tool never reaches the owner's identity here, and an API-key
 * write carries no user.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { requireSessionRole } from '../creation/sessionAccess';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { tenantHasFeature } from '../tenant/featureEntitlements';
import { armSessionSchedule } from './armSessionSchedule';
import { objectSchedulesNeedArming, objectSchedulesOf, type ScheduledObject } from './objectSchedules';
import { claimScheduleOwner, readScheduleOwner } from './sessionScheduleStore';

/** A board object as the arming policy sees it: `content` is optional, exactly as on `GraphObjectInput`. */
type BoardObject = ScheduledObject;

export interface ObjectArmInput {
  sessionId: string;
  tenantId: number;
  /** The person whose save this is; null for a write nobody made (agent tool, API key). */
  saverUserId: string | null;
  /** The authors of other saves coalesced into this one (the sync path batches a chunk's edits into one snapshot). */
  coalescedSaverIds?: readonly string[];
  before: readonly BoardObject[];
  after: readonly BoardObject[];
}

/** THE policy: arm the session alarm for an object schedule a board save added or changed — or leave it stored and inert. */
export async function armObjectSchedulesFor(db: Db, env: Env, input: ObjectArmInput): Promise<void> {
  const { sessionId, tenantId } = input;
  if (!objectSchedulesNeedArming(input.before, input.after)) return;
  try {
    const candidates = [...new Set([input.saverUserId, ...(input.coalescedSaverIds ?? [])].filter((id): id is string => !!id))];
    if (candidates.length === 0) return;
    const mayRun = async (userId: string) =>
      !!(await requireSessionRole(db, sessionId, tenantId, userId, 'runner', env)) && (await tenantHasFeature(env, tenantId, userId, 'scheduledRuns'));
    const target = { tenantId, sessionId };

    let owner = await readScheduleOwner(db, target);
    if (owner) {
      // Somebody else owns the schedule: nothing here arms or approves on their behalf.
      if (!candidates.includes(owner) || !(await mayRun(owner))) return;
    } else {
      let claimant: string | null = null;
      for (const candidate of candidates) {
        if (await mayRun(candidate)) { claimant = candidate; break; }
      }
      if (!claimant) return;
      // Compare-and-set: two members saving at once cannot both become owner; only the one who now owns it arms.
      owner = await claimScheduleOwner(db, target, claimant);
      if (owner !== claimant) return;
    }

    // Arm every clock. A board save never approves an object schedule (not even the owner's own: a coalesced save can carry an
    // editor's card in the same diff); approvals are given only when the owner saves the schedule settings.
    await armSessionSchedule(env, sessionId);
  } catch (error) {
    reportCaughtError(error, { source: 'application/schedule/armObjectSchedules.ts', operation: 'armObjectSchedulesFor', context: { sessionId } });
  }
}

/**
 * The sync path's arming, after a chunk's snapshot: `previous` (a read of the board's earlier snapshot) is only needed when the
 * board has an enabled object schedule NOW — with none there is nothing to arm (a schedule switched off disarms at the alarm's
 * next wake), so a chunk on a board without object schedules costs no second read. The snapshot is written from the chunk's
 * final committed state (the chunk's coalesced effects share it), so no schedule change is lost to the coalescing.
 */
export async function armAfterSyncedSnapshot(
  db: Db,
  env: Env,
  input: Omit<ObjectArmInput, 'before' | 'after'> & { objects: readonly BoardObject[]; previous: () => Promise<readonly BoardObject[]> },
): Promise<void> {
  if (objectSchedulesOf(input.objects, 'UTC').length === 0) return;
  await armObjectSchedulesFor(db, env, {
    sessionId: input.sessionId,
    tenantId: input.tenantId,
    saverUserId: input.saverUserId,
    coalescedSaverIds: input.coalescedSaverIds,
    before: await input.previous(),
    after: input.objects,
  });
}
