/**
 * The reassignment half of concluding a ceremony: the agent pool, the human-owned candidate tickets, the
 * attendance inputs (declined RSVPs, approved leave) and the write that hands a ticket to an agent. Split out of
 * `concludeCeremony.ts`, which keeps the ordering of the conclusion itself (attendance → gate → reassign →
 * dispatch → outcome) and re-exports {@link CEREMONY_TARGET_TYPE}.
 */
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { meetingAttendees, tasks } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { TaskStatus } from '../../domain/shared/types';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { publishProjectStaffingChanged } from '../swimlane/boardChangePublisher';
import { recordActivity, type ActorIdentity } from '../activity/activityLog';
import { isHumanSeat, type ReassignmentPlan, type ReassignmentTarget } from './ceremonyAttendance';
import { notifyReassignedAway } from './ceremonyNotifier';
import { readMemberProfiles } from '../member/memberProfiles';
import { isOnPtoAt, parsePtoBlocks } from '../member/ptoWindows';

/** Statuses whose tickets can still change hands. Terminal work has nothing to hand over. */
const REASSIGNABLE_STATUSES: string[] = [
  TaskStatus.BACKLOG, TaskStatus.TODO, TaskStatus.READY,
  TaskStatus.IN_PROGRESS, TaskStatus.IN_REVIEW, TaskStatus.BLOCKED,
];

/** `activity_log.target_type` for every ceremony journal row — the history detail reads this. */
export const CEREMONY_TARGET_TYPE = 'ceremony_session';

/** Agent seats at the table, in turn order — the pool reassignment hands work to. */
export function agentTargets(
  participants: Array<{ memberKind: string; memberRef: string; memberName: string; turnOrder: number }>,
): ReassignmentTarget[] {
  return participants
    .filter((p) => !isHumanSeat(p.memberKind) && p.memberRef)
    .sort((a, b) => a.turnOrder - b.turnOrder)
    .map((p) => ({ memberKind: p.memberKind, memberRef: p.memberRef, memberName: p.memberName }));
}

/**
 * Apply one reassignment plan to the board. Writes go through the task columns directly
 * rather than the REST handler because there is no request to attribute them to; the
 * lane-entry auto-run that a PATCH would have fired happens anyway in step 5, where the
 * whole project's agent-owned work is dispatched through the canonical gate.
 */
export async function applyReassignments(
  env: Env,
  db: Db,
  args: { tenantId: number; projectId: number; sessionId: string; kind: string; actor: ActorIdentity },
  plan: ReassignmentPlan,
): Promise<number> {
  let applied = 0;
  for (const r of plan.reassignments) {
    try {
      const target = r.to.memberKind === 'host_agent'
        ? { assignedAgentHostId: Number(r.to.memberRef), assignedAgentRef: null }
        : { assignedAgentHostId: null, assignedAgentRef: r.to.memberRef };
      await db
        .update(tasks)
        .set({ assignedUserId: null, ...target, updatedAt: new Date() })
        // Re-assert the previous owner in the predicate: if the person came back and
        // grabbed their ticket between the plan and this write, the update matches
        // nothing rather than taking it off them a second time.
        .where(scopedToTenant(tasks, args.tenantId, eq(tasks.id, r.taskId), eq(tasks.assignedUserId, r.fromUserId)));
      applied += 1;

      await recordActivity(env, db, {
        tenantId: args.tenantId,
        projectId: args.projectId,
        actor: args.actor,
        verb: 'ceremony.task.reassigned',
        targetType: CEREMONY_TARGET_TYPE,
        targetId: args.sessionId,
        targetLabel: r.taskKey ?? r.taskTitle ?? String(r.taskId),
        summary:
          `Reassigned ${r.taskKey ?? `task ${r.taskId}`} from ${r.fromName} (absent) to ` +
          `${r.to.memberName} after ~${r.idleHours}h idle.`,
        metadata: {
          taskId: r.taskId, taskKey: r.taskKey,
          fromUserId: r.fromUserId, fromName: r.fromName,
          toKind: r.to.memberKind, toRef: r.to.memberRef, toName: r.to.memberName,
          idleHours: r.idleHours, kind: args.kind,
        },
      });

      // The affected person is by construction the one who did not see this happen.
      await notifyReassignedAway(env, db, {
        tenantId: args.tenantId, projectId: args.projectId,
        userId: r.fromUserId, sessionId: args.sessionId, kind: args.kind,
        taskKey: r.taskKey, taskTitle: r.taskTitle,
        agentName: r.to.memberName, idleHours: r.idleHours,
      });
    } catch (err) {
      reportCaughtError(err, { source: 'application/ceremony/concludeCeremonyReassign.ts', operation: 'applyReassignments', context: { logMessage: `[ceremony:conclude] reassignment failed task=${r.taskId}`, details: err } });
    }
  }
  // Owners changed outside any REST route: tell the board so its owner chips refresh.
  if (applied > 0) await publishProjectStaffingChanged(env, args.tenantId, args.projectId);
  return applied;
}

/**
 * The member refs that DECLINED this ceremony's companion meeting.
 *
 * Never throws — attendance resolution must survive a meetings-table problem, and the
 * pre-existing behaviour (no decline signal at all) is the safe degrade.
 */
export async function loadDeclinedRsvps(db: Db, tenantId: number, meetingId: string | null): Promise<Set<string>> {
  if (!meetingId) return new Set();
  try {
    const rows = await db
      .select({ memberRef: meetingAttendees.memberRef })
      .from(meetingAttendees)
      .where(scopedToTenant(meetingAttendees, tenantId, eq(meetingAttendees.meetingId, meetingId), eq(meetingAttendees.response, 'declined')));
    return new Set(rows.map((r) => r.memberRef));
  } catch (err) {
    reportCaughtError(err, { source: 'application/ceremony/concludeCeremonyReassign.ts', operation: 'loadDeclinedRsvps', context: { details: { meetingId } } });
    return new Set();
  }
}

/**
 * Which human seats were on approved leave at `at`, keyed by member ref (0366).
 *
 * One cached read of the tenant's profiles serves the whole roster — the alternative
 * (a profile lookup per participant) is an N+1 on a path that already runs per ceremony
 * per project. Best-effort: if profiles cannot be read, nobody is marked on leave, which
 * degrades to the pre-0366 behaviour rather than excusing everyone.
 */
export async function loadPtoAt(
  env: Env,
  db: Db,
  tenantId: number,
  roster: Array<{ memberKind: string; memberRef: string }>,
  at: Date,
): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  const humanRefs = new Set(roster.filter((p) => isHumanSeat(p.memberKind)).map((p) => p.memberRef));
  if (humanRefs.size === 0) return out;
  try {
    const profiles = await readMemberProfiles(env, db, tenantId);
    for (const profile of profiles) {
      if (profile.memberKind !== 'human' || !humanRefs.has(profile.memberRef)) continue;
      out.set(profile.memberRef, isOnPtoAt(parsePtoBlocks(profile.pto), at));
    }
  } catch (err) {
    reportCaughtError(err, { source: 'application/ceremony/concludeCeremonyReassign.ts', operation: 'loadPtoAt', context: { logMessage: `[ceremony:conclude] PTO lookup failed tenant=${tenantId}`, details: err } });
  }
  return out;
}

/** Human-owned, non-terminal tickets on this project — the reassignment candidate pool. */
export async function loadReassignableTasks(db: Db, tenantId: number, projectId: number, ownerIds: string[]) {
  if (ownerIds.length === 0) return [];
  return db
    .select({
      id: tasks.id,
      key: tasks.key,
      title: tasks.title,
      status: tasks.status,
      assignedUserId: tasks.assignedUserId,
      lastWorkedAt: tasks.lastWorkedAt,
      updatedAt: tasks.updatedAt,
    })
    .from(tasks)
    .where(scopedToTenant(tasks, tenantId, eq(tasks.projectId, projectId), inArray(tasks.status, REASSIGNABLE_STATUSES), inArray(tasks.assignedUserId, ownerIds)))
    .limit(500);
}
