/**
 * One scheduled run of a Creation Session — what the session's Durable Object alarm does when
 * it fires (`infrastructure/relay/SessionScheduleDO.ts`).
 *
 * The order is the policy, and it is the whole of it:
 *   1. the session is gone, or its schedule is off      → nothing runs, the alarm disarms;
 *   2. the plan does not include `scheduledRuns` (Free) → refused, recorded, the alarm DISARMS
 *      (a downgraded workspace stops spending; saving the schedule again re-arms it);
 *   3. the container minutes are used and the credits cannot cover the next minute
 *      → refused with the 402 `container_minutes_exhausted` refusal, recorded, and the alarm
 *      stays armed (the allowance resets monthly, or credits are bought);
 *   4. otherwise the session runs on the {@link SessionRunHost} (a headless container that
 *      loads the session and runs its Play), and the outcome is recorded.
 *
 * Minutes are NOT counted here: the container's own start/stop are recorded by
 * `ManagedContainerDO` as a `container_minutes` spend (`runtime/containerMinutes.ts`), the
 * same meter every container draws on — a scheduled run has no meter of its own.
 *
 * Everything outside the policy is a port, so the alarm is testable with a fake clock.
 */
import type { PlanLimitRefusalInput } from '@builderforce/spend-contract';
import type { GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import { dueAt, nextDue, type DueNow, type ObjectSchedule } from './objectSchedules';
import type { SessionSchedule } from './sessionSchedule';

/** What the alarm needs to know about the session it wakes. */
export interface ScheduledSessionFacts {
  sessionId: string;
  tenantId: number;
  schedule: SessionSchedule | null;
  /** The member who saved the schedule — the run acts as them, on their board grant. */
  ownerUserId: string | null;
  /** The enabled schedules of the session's own objects (WC-G023), read in the session schedule's zone. Absent: none. */
  objectSchedules?: readonly ObjectSchedule[];
  /** The grant set the owner pre-approved for unattended runs (WC-G020). Absent / null: nothing approved. */
  grantApproval?: GrantApproval | null;
}

export type ScheduledRunStatus = 'succeeded' | 'failed' | 'refused';

/** The run record written onto the session (`creation_sessions.schedule_last_run`). */
export interface ScheduledRunRecord {
  runId: string;
  status: ScheduledRunStatus;
  startedAt: string;
  finishedAt: string;
  /** Machine reason for a refusal / failure (`plan_required`, `container_minutes_exhausted`, …). */
  reason?: string;
  /** The HTTP status the refusal carries — 402 for a plan / allowance wall. */
  httpStatus?: number;
  /** The shared `PlanLimitRefusal` input, when the allowance refused the run. */
  refusal?: PlanLimitRefusalInput;
  /** A short detail from the container (never a token). */
  detail?: string;
}

/** The request the run host gets — everything a headless container needs to run the session. */
export interface SessionRunRequest {
  runId: string;
  sessionId: string;
  tenantId: number;
  ownerUserId: string;
  /** The run's hard ceiling; the host stops the container by then. */
  maxRunMs: number;
  /** The session-level schedule is due at this wake (the whole session runs). */
  sessionDue?: boolean;
  /** The objects whose own schedule is due at this wake (WC-G023); the run is scoped to them when `sessionDue` is false. */
  dueObjectIds?: string[];
  /** The grant set the owner pre-approved (WC-G020), or null. An unattended run accepts EXACTLY this set (`reviewUnattended`). */
  approvedGrants?: GrantApproval | null;
}

export interface SessionRunOutcome {
  status: 'succeeded' | 'failed';
  detail?: string;
}

/**
 * THE port a cloud host runs a session through: start the headless web container, load the
 * session, run its Play (the board's `?play=scheduled` path, `frontend/src/lib/workspace/scheduledPlay.ts`) and the
 * runtime scheduler's due work (`runDue()` through the runtime's `ScheduleHost` port, with the cloud host
 * `frontend/src/lib/runTarget/cloudScheduleHost.ts`, whose cursors live on the session row), stop. The adapter is
 * `infrastructure/relay/sessionContainerRunHost.ts`.
 */
export interface SessionRunHost {
  run(request: SessionRunRequest): Promise<SessionRunOutcome>;
}

export interface ScheduledSessionRunDeps {
  now(): number;
  newRunId(): string;
  loadSession(sessionId: string): Promise<ScheduledSessionFacts | null>;
  /** Plan entitlement to `scheduledRuns`, evaluated for the schedule's owner. */
  isEntitled(tenantId: number, userId: string | null): Promise<boolean>;
  /** The container-minutes gate (`credits/containerMinutesGate.ts`): a refusal, or null. */
  checkMinutes(tenantId: number): Promise<PlanLimitRefusalInput | null>;
  host: SessionRunHost;
  /** Persist the run record and the next fire time (null = disarmed), on the session's tenant. */
  recordRun(target: { tenantId: number; sessionId: string }, record: ScheduledRunRecord, nextRunAt: Date | null, options?: { keepLastRun?: boolean }): Promise<void>;
}

/** A scheduled run may hold its container this long at most. */
export const SCHEDULED_RUN_MAX_MS = 15 * 60_000;

/** How long the alarm waits before looking again after the plan refused a run while object schedules remain. */
export const PLAN_REFUSED_BACKOFF_MS = 24 * 60 * 60_000;

export interface ScheduledFireResult {
  /** When the alarm should fire next; null = disarm. */
  nextRunAt: Date | null;
  record: ScheduledRunRecord | null;
}

/** When a session's alarm should next fire, from its stored schedule (null = do not arm). */
export function nextFireFor(facts: ScheduledSessionFacts | null, nowMs: number): Date | null {
  return facts ? nextDue(planOf(facts), new Date(nowMs))?.at ?? null : null;
}

/** Every clock the session has: its own schedule and its objects' (WC-G023) — ONE alarm serves them all. */
export const planOf = (facts: ScheduledSessionFacts) => ({ session: facts.schedule, objects: facts.objectSchedules ?? [] });

/**
 * `dueAtMs` is the instant the alarm was armed for (the Durable Object keeps it): what is due is read AT that instant, so a
 * late wake still runs exactly what was scheduled. Absent (an older cursor): the session-level run, as before.
 */
export async function runScheduledSession(deps: ScheduledSessionRunDeps, sessionId: string, dueAtMs?: number): Promise<ScheduledFireResult> {
  const facts = await deps.loadSession(sessionId);
  const startedMs = deps.now();
  if (!facts || !nextFireFor(facts, startedMs)) return { nextRunAt: null, record: null };

  const due: DueNow = dueAtMs !== undefined
    ? dueAt(planOf(facts), new Date(dueAtMs))
    : { at: new Date(startedMs), sessionDue: facts.schedule?.enabled === true, objectIds: [] };
  // A wake that finds nothing due (a schedule edited since it was armed) runs nothing and re-arms.
  if (!due.sessionDue && due.objectIds.length === 0) return { nextRunAt: nextFireFor(facts, deps.now()), record: null };

  const base = { runId: deps.newRunId(), startedAt: new Date(startedMs).toISOString() };
  // The next fire is read from the clock at the END of the run, so a long run never arms an
  // alarm in the past (which would fire again at once).
  const finish = async (
    record: Omit<ScheduledRunRecord, 'runId' | 'startedAt' | 'finishedAt'>,
    rearm: boolean | { afterMs: number },
  ): Promise<ScheduledFireResult> => {
    const finishedMs = deps.now();
    const next = typeof rearm === 'object' ? new Date(finishedMs + rearm.afterMs) : rearm ? nextFireFor(facts, finishedMs) : null;
    const full: ScheduledRunRecord = { ...base, ...record, finishedAt: new Date(finishedMs).toISOString() };
    const target = { tenantId: facts.tenantId, sessionId };
    if (typeof rearm === 'object') await deps.recordRun(target, full, next, { keepLastRun: true });
    else await deps.recordRun(target, full, next);
    return { nextRunAt: next, record: full };
  };

  if (!facts.ownerUserId || !(await deps.isEntitled(facts.tenantId, facts.ownerUserId))) {
    // Refused. With object schedules left the alarm is not disarmed (a card that shows a schedule would otherwise never run
    // again, even after the plan is restored) but it backs off to a day, and the refusal does not overwrite the last REAL run
    // (it is returned to the alarm to report). Restoring the plan re-arms through the normal schedule save.
    return finish({ status: 'refused', reason: 'plan_required', httpStatus: 402 }, (facts.objectSchedules?.length ?? 0) > 0 ? { afterMs: PLAN_REFUSED_BACKOFF_MS } : false);
  }
  const refusal = await deps.checkMinutes(facts.tenantId);
  if (refusal) {
    return finish({ status: 'refused', reason: refusal.code, httpStatus: 402, refusal }, true);
  }

  try {
    const outcome = await deps.host.run({
      runId: base.runId,
      sessionId,
      tenantId: facts.tenantId,
      ownerUserId: facts.ownerUserId,
      maxRunMs: SCHEDULED_RUN_MAX_MS,
      sessionDue: due.sessionDue,
      dueObjectIds: due.objectIds,
      approvedGrants: facts.grantApproval ?? null,
    });
    return finish({ status: outcome.status, ...(outcome.detail ? { detail: outcome.detail.slice(0, 300) } : {}) }, true);
  } catch (error) {
    const detail = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    return finish({ status: 'failed', reason: 'host_error', detail }, true);
  }
}
