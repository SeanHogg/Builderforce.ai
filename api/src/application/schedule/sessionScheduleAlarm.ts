/**
 * What a session's schedule alarm decides, apart from how the Durable Object stores it
 * (`infrastructure/relay/SessionScheduleDO.ts` keeps the cursor and sets the alarm; every decision is here):
 *
 *   - `realSessionScheduleDeps`: the ports the alarm runs on over the real database, wake runner and container host;
 *   - `settleAlarm`: run the session once for the instant the alarm was armed for, and say when to arm next. A run that
 *     cannot even be recorded (database down) must not stop the schedule for good: it is reported and the schedule is
 *     tried again at its next fire — or one floor interval out when even the schedule cannot be read.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { DurableErrorReporter } from '../observability/durableErrorReporter';
import { SCHEDULE_FLOOR_MINUTES } from './sessionSchedule';
import { loadScheduledSessionFacts, writeScheduleState } from './sessionScheduleStore';
import { nextFireFor, runScheduledSession, type SessionRunHost } from './scheduledSessionRun';
import { scheduledRunDeps } from './scheduledRunWiring';

/** The ports the alarm runs on — real ones by default, fakes in tests. */
export interface SessionScheduleDeps {
  now(): number;
  /** The next fire of the session's stored schedule (null = do not arm); also mirrors it on the row. */
  nextRunAt(sessionId: string): Promise<Date | null>;
  /** Run once; returns the next fire (null = disarm). */
  fire(sessionId: string): Promise<Date | null>;
  /**
   * `fire` for the instant the alarm was armed for (WC-G023): the session-level run and each object's own schedule are
   * due or not AT that instant. Preferred over `fire` when the cursor holds one.
   */
  fireDue?(sessionId: string, dueAtMs: number): Promise<Date | null>;
}

/** The alarm's ports over the real database; `host` is the container adapter the infrastructure layer supplies. */
export function realSessionScheduleDeps(env: Env, db: Db, host: SessionRunHost): SessionScheduleDeps {
  const run = (sessionId: string, dueAtMs?: number) => runScheduledSession(scheduledRunDeps(env, host), sessionId, dueAtMs).then((outcome) => outcome.nextRunAt);
  return {
    now: () => Date.now(),
    async nextRunAt(sessionId) {
      const facts = await loadScheduledSessionFacts(db, sessionId);
      const next = nextFireFor(facts, Date.now());
      // The mirror write is scoped to the tenant read off the row; a session that is gone or
      // no longer active has no facts, never runs, and so has nothing to mirror.
      if (facts) await writeScheduleState(db, { tenantId: facts.tenantId, sessionId }, { nextRunAt: next });
      return next;
    },
    fire: (sessionId) => run(sessionId),
    fireDue: (sessionId, dueAtMs) => run(sessionId, dueAtMs),
  };
}

/** When to arm next: `next` (null = disarm), and the instant a wake at it runs what was due at (default: `next` itself). */
export interface NextArming { next: Date | null; dueAt?: number }

/** Run the session once for the armed instant and say how to re-arm; never throws (a failure is reported and retried). */
export async function settleAlarm(
  deps: SessionScheduleDeps,
  cursor: { sessionId: string; dueAt?: number },
  reportError: DurableErrorReporter,
): Promise<NextArming> {
  try {
    const next = cursor.dueAt !== undefined && deps.fireDue ? await deps.fireDue(cursor.sessionId, cursor.dueAt) : await deps.fire(cursor.sessionId);
    return { next };
  } catch (error) {
    reportError(error, { operation: 'alarm', context: { sessionId: cursor.sessionId } });
  }
  try {
    return { next: await deps.nextRunAt(cursor.sessionId) };
  } catch (nextError) {
    // Even the schedule cannot be read: retry one floor interval out, for the instant that failed.
    reportError(nextError, { operation: 'alarm.nextRunAt', context: { sessionId: cursor.sessionId } });
    return { next: new Date(deps.now() + SCHEDULE_FLOOR_MINUTES * 60_000), dueAt: cursor.dueAt };
  }
}
