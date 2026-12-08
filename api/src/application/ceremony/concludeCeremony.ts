import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * concludeCeremonySession — THE one way a ceremony ends.
 *
 * There are two callers and there must never be a third behaviour:
 *   • `POST /sessions/:id/complete` — a human clicked Complete.
 *   • `runCeremonyReaper` — nobody clicked anything and the session ran past its
 *     maximum duration, so the manager closes it.
 *
 * Before this existed only the first path closed a session, which meant a scheduled
 * ceremony could never end at all: `uq_ceremony_session_active(project_id, kind)` allows
 * exactly one live session per board+kind, so the first standup nobody closed silently
 * blocked EVERY future standup on that board while the schedule dutifully recorded
 * 'already_active' every morning.
 *
 * WHAT CONCLUDING DOES, in order:
 *   1. accrue the final speaking turn (unchanged behaviour),
 *   2. RESOLVE ATTENDANCE — who was actually here (0365),
 *   3. decide whether the ceremony may be CONDUCTED at all,
 *   4. if so: apply the agent-reassignment rules, then dispatch agent-owned work,
 *   5. write the outcome + counters, and journal every step to `activity_log`.
 *
 * STEP 3 IS THE GATE. A session no human attended is only conducted when the resolved
 * manager policy grants `allowUnattendedCeremonies`. Otherwise it is closed as
 * `abandoned` with close_reason 'no_humans': recorded in full, so the history shows a
 * standup the team skipped, but with nothing done on their behalf. A human-facilitated
 * session is always conducted — someone was in the room.
 */

import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import {
  ceremonyParticipants, ceremonySchedules, ceremonySessions, projects,
} from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { getEffectiveManagerPolicy } from '../manager/ManagerService';
import type { EffectiveManagerPolicy } from '../manager/managerPolicy';
import { recordActivity, SYSTEM_ACTOR, type ActorIdentity } from '../activity/activityLog';
import {
  resolveAttendance, selectReassignments,
  type AttendanceSource, type AttendanceSummary, type AttendanceVerdict,
  type ReassignmentPlan,
} from './ceremonyAttendance';
import { dispatchCeremonyCompletion } from './dispatchCeremonyCompletion';
import { endCeremonyMeeting } from './ceremonyMeeting';
import { concludeCeremonyMinutes } from './concludeCeremonyMinutes';
import {
  CEREMONY_TARGET_TYPE, agentTargets, applyReassignments, loadDeclinedRsvps, loadPtoAt, loadReassignableTasks,
} from './concludeCeremonyReassign';

// The reassignment half (agent pool, candidate tickets, leave/RSVP inputs, the write) lives in
// `concludeCeremonyReassign.ts`; the journal target type is re-exported for the routes.
export { CEREMONY_TARGET_TYPE };

/** How a session ended. Mirrors `ceremony_sessions.close_reason`. */
export type CeremonyCloseReason = 'facilitator' | 'unattended' | 'no_humans' | 'expired';

interface ConcludeResult {
  sessionId: string;
  status: 'completed' | 'abandoned';
  closeReason: CeremonyCloseReason;
  concludedBy: 'human' | 'manager' | 'system';
  attendance: AttendanceSummary;
  reassignment: ReassignmentPlan;
  dispatched: number;
}

interface ConcludeOptions {
  /** Who is ending it. 'human' when a facilitator clicked Complete. */
  concludedBy: 'human' | 'manager' | 'system';
  /** 'expired' when the reaper timed a session out; otherwise derived from attendance. */
  reasonHint?: 'expired';
  /** The audit actor. Defaults to the system actor (cron paths). */
  actor?: ActorIdentity;
  /** Pre-resolved policy, to avoid re-reading it in a loop over many sessions. */
  policy?: EffectiveManagerPolicy;
}

/**
 * Conclude one ACTIVE session. Returns null when the session is already concluded — the
 * idempotency guard that lets the reaper and a human's Complete click race safely.
 */
export async function concludeCeremonySession(
  env: Env,
  db: Db,
  session: typeof ceremonySessions.$inferSelect,
  opts: ConcludeOptions,
): Promise<ConcludeResult | null> {
  if (session.status !== 'active') return null;
  const now = new Date();
  const actor = opts.actor ?? SYSTEM_ACTOR;

  const roster = await db
    .select()
    .from(ceremonyParticipants)
    .where(scopedToTenant(ceremonyParticipants, session.tenantId, eq(ceremonyParticipants.sessionId, session.id)));

  // 1. Accrue the final speaking turn (behaviour preserved from the old route handler).
  if (session.currentTurn != null && session.turnStartedAt) {
    const speaking = roster.find((p) => p.turnOrder === session.currentTurn);
    const elapsed = now.getTime() - session.turnStartedAt.getTime();
    if (speaking && elapsed > 0) {
      await db
        .update(ceremonyParticipants)
        .set({ durationMs: speaking.durationMs + elapsed, updatedAt: now })
        .where(scopedToTenant(ceremonyParticipants, session.tenantId, eq(ceremonyParticipants.id, speaking.id)));
      speaking.durationMs += elapsed; // keep the in-memory copy honest for step 2
    }
  }

  // 2. Resolve attendance — one verdict per seat, written here.
  //
  // Approved leave (0366) is loaded first: `member_profiles.pto` had been write-only
  // since 0116 (the calendar sync fills it, nothing ever read it back), and this is its
  // first consumer. It matters because `absentHumans` is what the reassignment rules
  // read, so without it a holiday counts toward having your tickets handed to an agent.
  // ONE cached profiles read for the whole tenant — not per participant.
  const onPtoByRef = await loadPtoAt(env, db, session.tenantId, roster, now);
  // DECLINED INVITES (0292's `meeting_attendees.response`, first read here). An explicit
  // decline excuses the seat for the same reason approved leave does — see
  // `resolveAttendanceVerdict` step 5. One indexed read, skipped entirely for a ceremony
  // with no companion meeting.
  const declinedRefs = await loadDeclinedRsvps(db, session.tenantId, session.meetingId ?? null);

  const attendance = resolveAttendance(roster.map((p) => ({
    memberKind: p.memberKind,
    memberRef: p.memberRef,
    memberName: p.memberName,
    required: p.required,
    joinedAt: p.joinedAt,
    durationMs: p.durationMs,
    // A manual verdict is fed back in so the resolver returns it untouched — a human's
    // correction must survive a re-conclude, which is the whole reason the column exists.
    storedVerdict: p.attendance as AttendanceVerdict,
    storedSource: p.attendanceSource as AttendanceSource,
    onPto: onPtoByRef.get(p.memberRef) ?? false,
    declinedInvite: declinedRefs.has(p.memberRef),
  })));

  for (const p of roster) {
    const resolved = attendance.participants.find(
      (a) => a.memberKind === p.memberKind && a.memberRef === p.memberRef,
    );
    if (!resolved) continue;
    // Never rewrite a manual row — not even with the same value, so `attendance_set_by`
    // and `attendance_set_at` keep pointing at the person who actually decided it.
    if (resolved.source === 'manual') continue;
    await db
      .update(ceremonyParticipants)
      .set({ attendance: resolved.verdict, attendanceSource: resolved.source, updatedAt: now })
      .where(scopedToTenant(ceremonyParticipants, session.tenantId, eq(ceremonyParticipants.id, p.id)));
  }

  // 3. THE GATE. A human in the room means the ceremony happened, full stop. An empty
  //    room means it only happened if the workspace granted unattended ceremonies.
  const policy = opts.policy ?? await getEffectiveManagerPolicy(db, session.tenantId, session.projectId, env);
  const humanFacilitated = opts.concludedBy === 'human' || !attendance.unattended;
  const mayConduct = humanFacilitated || policy.allowUnattendedCeremonies;

  const closeReason: CeremonyCloseReason = humanFacilitated
    ? (opts.reasonHint === 'expired' ? 'expired' : 'facilitator')
    : (mayConduct ? 'unattended' : 'no_humans');
  const status: 'completed' | 'abandoned' = mayConduct ? 'completed' : 'abandoned';

  // 4 + 5. Conduct: reassign an absent owner's stale work, then dispatch agent-owned work.
  let reassignment: ReassignmentPlan = { reassignments: [], blocked: 'not_granted', deferred: 0 };
  let dispatched = 0;

  if (mayConduct) {
    const absentIds = attendance.absentHumans.map((p) => p.memberRef);
    const candidates = policy.allowAgentReassignment && absentIds.length > 0
      ? await loadReassignableTasks(db, session.tenantId, session.projectId, absentIds)
      : [];
    reassignment = selectReassignments({
      policy,
      attendance,
      tasks: candidates,
      agents: agentTargets(roster),
      now,
    });
    await applyReassignments(
      env, db,
      { tenantId: session.tenantId, projectId: session.projectId, sessionId: session.id, kind: session.kind, actor },
      reassignment,
    );

    // A session opened BY a schedule honours that schedule's autoDispatch flag; an
    // ad-hoc session always dispatches, preserving the behaviour of the browser loop this
    // replaced (there is no schedule to opt out on). Checked HERE rather than at the two
    // call sites so the reaper and a human's Complete click cannot disagree about it.
    let mayDispatch = true;
    if (session.scheduleId) {
      const [sched] = await db
        .select({ autoDispatch: ceremonySchedules.autoDispatch })
        .from(ceremonySchedules)
        .where(and(eq(ceremonySchedules.id, session.scheduleId), eq(ceremonySchedules.tenantId, session.tenantId)))
        .limit(1);
      mayDispatch = sched?.autoDispatch ?? true;
    }

    if (mayDispatch) {
      const result = await dispatchCeremonyCompletion(env, db, {
        tenantId: session.tenantId,
        projectId: session.projectId,
        sessionId: session.id,
      }).catch((err) => {
        reportCaughtError(err, { source: "application/ceremony/concludeCeremony.ts", operation: "result", context: { logMessage: '[ceremony:conclude] dispatch failed', details: err } });
        return { candidates: 0, dispatched: 0 };
      });
      dispatched = result.dispatched;
    }
  }

  await db
    .update(ceremonySessions)
    .set({
      status,
      endedAt: now,
      currentTurn: null,
      turnStartedAt: null,
      concludedBy: opts.concludedBy,
      closeReason,
      humansExpected: attendance.humansExpected,
      humansPresent: attendance.humansPresent,
      reassignedCount: reassignment.reassignments.length,
      dispatchedCount: dispatched,
      updatedAt: now,
    })
    .where(scopedToTenant(ceremonySessions, session.tenantId, eq(ceremonySessions.id, session.id)));

  // Close the companion meeting (0366). Without this the shell sits status='live'
  // forever and every "upcoming meetings" list — which filters on exactly that status —
  // keeps showing yesterday's standup as still running.
  await endCeremonyMeeting(db, session.meetingId, now).catch((err) => {
    reportCaughtError(err, { source: "application/ceremony/concludeCeremony.ts", operation: "concludeCeremonySession", context: { logMessage: `[ceremony:conclude] could not end companion meeting session=${session.id}`, details: err } });
  });

  // Minutes, and the stand-up card that convened this ceremony: a
  // concluded ceremony's minutes are written if they were not already, and land on every
  // board holding its card. Best-effort and self-reporting — never blocks the close.
  await concludeCeremonyMinutes(db, env, { id: session.id, tenantId: session.tenantId, meetingId: session.meetingId ?? null, status });

  // The close itself is journalled last so the history detail reads in causal order.
  const [project] = await db
    .select({ name: projects.name })
    .from(projects)
    .where(scopedToTenant(projects, session.tenantId, eq(projects.id, session.projectId)))
    .limit(1);

  await recordActivity(env, db, {
    tenantId: session.tenantId,
    segmentId: session.segmentId,
    projectId: session.projectId,
    actor,
    verb: status === 'completed' ? 'ceremony.completed' : 'ceremony.abandoned',
    targetType: CEREMONY_TARGET_TYPE,
    targetId: session.id,
    targetLabel: `${session.kind}${project?.name ? ` — ${project.name}` : ''}`,
    summary: status === 'completed'
      ? `${session.kind} concluded: ${attendance.humansPresent}/${attendance.humansExpected} attended, ` +
        `${reassignment.reassignments.length} reassigned, ${dispatched} agent runs started.`
      : `${session.kind} abandoned: nobody attended and unattended ceremonies are not enabled for this project.`,
    metadata: {
      kind: session.kind, closeReason, concludedBy: opts.concludedBy,
      humansExpected: attendance.humansExpected, humansPresent: attendance.humansPresent,
      absent: attendance.absentHumans.map((p) => ({ ref: p.memberRef, name: p.memberName })),
      reassigned: reassignment.reassignments.length,
      reassignmentBlocked: reassignment.blocked,
      reassignmentDeferred: reassignment.deferred,
      dispatched,
      durationMs: now.getTime() - session.startedAt.getTime(),
    },
  });

  return {
    sessionId: session.id,
    status,
    closeReason,
    concludedBy: opts.concludedBy,
    attendance,
    reassignment,
    dispatched,
  };
}

/**
 * Record that a member is in the room right now.
 *
 * Called by the live stage's heartbeat. `joinedAt` is set once (first sighting) and
 * `leftAt` moves forward on every beat, so the pair reads as "was here from X to Y".
 * A member not on the roster is seated ad-hoc with `required = false` — they turned up,
 * which is worth recording, but they were never expected and so can never be a no-show.
 */
export async function recordCeremonyPresence(
  db: Db,
  args: {
    tenantId: number;
    segmentId: string | null;
    sessionId: string;
    memberKind: string;
    memberRef: string;
    memberName: string;
  },
): Promise<void> {
  const now = new Date();
  const [existing] = await db
    .select({ id: ceremonyParticipants.id, joinedAt: ceremonyParticipants.joinedAt })
    .from(ceremonyParticipants)
    .where(scopedToTenant(ceremonyParticipants, args.tenantId, eq(ceremonyParticipants.sessionId, args.sessionId), eq(ceremonyParticipants.memberKind, args.memberKind), eq(ceremonyParticipants.memberRef, args.memberRef)))
    .limit(1);

  if (existing) {
    await db
      .update(ceremonyParticipants)
      .set({ joinedAt: existing.joinedAt ?? now, leftAt: now, updatedAt: now })
      .where(scopedToTenant(ceremonyParticipants, args.tenantId, eq(ceremonyParticipants.id, existing.id)));
    return;
  }

  // Ad-hoc joiner. Seat them after the existing roster so turn order stays stable.
  const seated = await db
    .select({ turnOrder: ceremonyParticipants.turnOrder })
    .from(ceremonyParticipants)
    .where(scopedToTenant(ceremonyParticipants, args.tenantId, eq(ceremonyParticipants.sessionId, args.sessionId)));
  const nextTurn = seated.reduce((max, s) => Math.max(max, s.turnOrder + 1), 0);

  await db.insert(ceremonyParticipants).values({
    tenantId: args.tenantId,
    segmentId: args.segmentId ?? undefined,
    sessionId: args.sessionId,
    memberKind: args.memberKind,
    memberRef: args.memberRef,
    memberName: args.memberName,
    turnOrder: nextTurn,
    required: false,
    joinedAt: now,
    leftAt: now,
    attendance: 'unknown',
    updatedAt: now,
  });
}
