/**
 * SessionScheduleDO — the clock of ONE scheduled Creation Session: a per-session Durable Object
 * alarm, and nothing Worker-wide (docs/specs/zero-cost-platform.md, operator decision
 * 2026-12-09: platform cron stays forbidden; paid sessions get per-session alarms).
 *
 *   POST /arm   { sessionId } → read the session's schedule, arm the alarm for its next fire
 *                               (or disarm when it is off); answers `{ nextRunAt }`
 *   alarm()                   → run the session once (`runScheduledSession`: entitlement, the
 *                               container-minutes gate, the headless container), then re-arm
 *
 * Every decision is the application layer's (`application/schedule/`); this class persists the
 * session id, wires the real dependencies and sets the alarm. One instance per session:
 * `idFromName('session-schedule:<sessionId>')`.
 */
import type { Env } from '../../env';
import { readJsonBody } from '../../domain/shared/json';
import { createDurableErrorReporter, type DurableErrorReporter } from '../../application/observability/durableErrorReporter';
import { SCHEDULE_FLOOR_MINUTES } from '../../application/schedule/sessionSchedule';
import { createAlarmCursor, type AlarmCursor } from './alarmCursor';

/** `dueAt`: the instant this arming was for (ms) — what a wake runs is read AT it, so a late wake still runs what was scheduled. */
interface ScheduleCursor { sessionId: string; dueAt?: number }

/** The ports the object runs on — real ones by default, fakes in tests. */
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

async function realDeps(env: Env): Promise<SessionScheduleDeps> {
  const [{ buildDatabase }, store, run, wiring, host] = await Promise.all([
    import('../database/connection'),
    import('../../application/schedule/sessionScheduleStore'),
    import('../../application/schedule/scheduledSessionRun'),
    import('../../application/schedule/scheduledRunWiring'),
    import('./sessionContainerRunHost'),
  ]);
  const db = buildDatabase(env);
  return {
    now: () => Date.now(),
    async nextRunAt(sessionId) {
      const facts = await store.loadScheduledSessionFacts(db, sessionId);
      const next = run.nextFireFor(facts, Date.now());
      // The mirror write is scoped to the tenant read off the row; a session that is gone or
      // no longer active has no facts, never runs, and so has nothing to mirror.
      if (facts) await store.writeScheduleState(db, { tenantId: facts.tenantId, sessionId }, { nextRunAt: next });
      return next;
    },
    async fire(sessionId) {
      return (await run.runScheduledSession(wiring.scheduledRunDeps(env, host.sessionContainerRunHost(env)), sessionId)).nextRunAt;
    },
    async fireDue(sessionId, dueAtMs) {
      return (await run.runScheduledSession(wiring.scheduledRunDeps(env, host.sessionContainerRunHost(env)), sessionId, dueAtMs)).nextRunAt;
    },
  };
}

export class SessionScheduleDO implements DurableObject {
  declare readonly '__DURABLE_OBJECT_BRAND': never;
  private readonly reportError: DurableErrorReporter;
  private readonly cursor: AlarmCursor<ScheduleCursor>;
  private depsPromise?: Promise<SessionScheduleDeps>;

  constructor(private readonly state: DurableObjectState, private readonly env: Env, deps?: SessionScheduleDeps) {
    this.reportError = createDurableErrorReporter('infrastructure/relay/SessionScheduleDO.ts', env, state);
    if (deps) this.depsPromise = Promise.resolve(deps);
    this.cursor = createAlarmCursor<ScheduleCursor>(() => state.storage, 'session', () => Date.now());
  }

  private deps(): Promise<SessionScheduleDeps> {
    return this.depsPromise ??= realDeps(this.env);
  }

  /**
   * Arm for `next`, or disarm (and forget the session) when there is no next fire. `dueAt` is the instant the wake runs
   * what was due at: `next` itself for a normal arming, the FAILED instant for the floor retry (so a late retry still runs
   * the objects that were due then, not a session-level run off the schedule).
   */
  private async armFor(sessionId: string, next: Date | null, dueAt: number | undefined = next?.getTime()): Promise<void> {
    if (!next) {
      await this.cursor.clear();
      return;
    }
    await this.cursor.save({ sessionId, ...(dueAt !== undefined ? { dueAt } : {}) });
    await this.state.storage.setAlarm(next.getTime());
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname.endsWith('/arm')) {
      const body = await readJsonBody<ScheduleCursor>(request);
      if (!body?.sessionId) return new Response('bad request', { status: 400 });
      const next = await (await this.deps()).nextRunAt(body.sessionId);
      await this.armFor(body.sessionId, next);
      return Response.json({ nextRunAt: next ? next.toISOString() : null });
    }
    return new Response('not found', { status: 404 });
  }

  async alarm(): Promise<void> {
    const cursor = await this.cursor.load();
    if (!cursor) return;
    const deps = await this.deps();
    try {
      const next = cursor.dueAt !== undefined && deps.fireDue ? await deps.fireDue(cursor.sessionId, cursor.dueAt) : await deps.fire(cursor.sessionId);
      await this.armFor(cursor.sessionId, next);
    } catch (error) {
      // A run that cannot even be recorded (database down) must not stop the schedule for
      // good: report it and try again at the schedule's next fire (or one floor interval out
      // when even the schedule cannot be read).
      this.reportError(error, { operation: 'alarm', context: { sessionId: cursor.sessionId } });
      let next: Date | null;
      try {
        next = await deps.nextRunAt(cursor.sessionId);
      } catch (nextError) {
        // Even the schedule cannot be read: retry one floor interval out, for the instant that failed.
        this.reportError(nextError, { operation: 'alarm.nextRunAt', context: { sessionId: cursor.sessionId } });
        await this.armFor(cursor.sessionId, new Date(deps.now() + SCHEDULE_FLOOR_MINUTES * 60_000), cursor.dueAt);
        return;
      }
      await this.armFor(cursor.sessionId, next);
    }
  }
}
