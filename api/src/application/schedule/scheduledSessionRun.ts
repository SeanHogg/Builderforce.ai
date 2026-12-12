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
import { nextScheduledRun, type SessionSchedule } from './sessionSchedule';

/** What the alarm needs to know about the session it wakes. */
export interface ScheduledSessionFacts {
  sessionId: string;
  tenantId: number;
  schedule: SessionSchedule | null;
  /** The member who saved the schedule — the run acts as them, on their board grant. */
  ownerUserId: string | null;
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
  recordRun(target: { tenantId: number; sessionId: string }, record: ScheduledRunRecord, nextRunAt: Date | null): Promise<void>;
}

/** A scheduled run may hold its container this long at most. */
export const SCHEDULED_RUN_MAX_MS = 15 * 60_000;

export interface ScheduledFireResult {
  /** When the alarm should fire next; null = disarm. */
  nextRunAt: Date | null;
  record: ScheduledRunRecord | null;
}

/** When a session's alarm should next fire, from its stored schedule (null = do not arm). */
export function nextFireFor(facts: ScheduledSessionFacts | null, nowMs: number): Date | null {
  return facts ? nextScheduledRun(facts.schedule, new Date(nowMs)) : null;
}

export async function runScheduledSession(deps: ScheduledSessionRunDeps, sessionId: string): Promise<ScheduledFireResult> {
  const facts = await deps.loadSession(sessionId);
  const startedMs = deps.now();
  if (!facts || !nextFireFor(facts, startedMs)) return { nextRunAt: null, record: null };

  const base = { runId: deps.newRunId(), startedAt: new Date(startedMs).toISOString() };
  // The next fire is read from the clock at the END of the run, so a long run never arms an
  // alarm in the past (which would fire again at once).
  const finish = async (record: Omit<ScheduledRunRecord, 'runId' | 'startedAt' | 'finishedAt'>, rearm: boolean): Promise<ScheduledFireResult> => {
    const finishedMs = deps.now();
    const next = rearm ? nextFireFor(facts, finishedMs) : null;
    const full: ScheduledRunRecord = { ...base, ...record, finishedAt: new Date(finishedMs).toISOString() };
    await deps.recordRun({ tenantId: facts.tenantId, sessionId }, full, next);
    return { nextRunAt: next, record: full };
  };

  if (!facts.ownerUserId || !(await deps.isEntitled(facts.tenantId, facts.ownerUserId))) {
    return finish({ status: 'refused', reason: 'plan_required', httpStatus: 402 }, false);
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
    });
    return finish({ status: outcome.status, ...(outcome.detail ? { detail: outcome.detail.slice(0, 300) } : {}) }, true);
  } catch (error) {
    const detail = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    return finish({ status: 'failed', reason: 'host_error', detail }, true);
  }
}
