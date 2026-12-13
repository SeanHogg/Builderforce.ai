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
import { realSessionScheduleDeps, settleAlarm, type SessionScheduleDeps } from '../../application/schedule/sessionScheduleAlarm';
import { createAlarmCursor, type AlarmCursor } from './alarmCursor';

/** `dueAt`: the instant this arming was for (ms) — what a wake runs is read AT it, so a late wake still runs what was scheduled. */
interface ScheduleCursor { sessionId: string; dueAt?: number }

export type { SessionScheduleDeps };

/** The real ports: the application's, over this deployment's database and the session container host. */
async function realDeps(env: Env): Promise<SessionScheduleDeps> {
  const [{ buildDatabase }, host] = await Promise.all([import('../database/connection'), import('./sessionContainerRunHost')]);
  return realSessionScheduleDeps(env, buildDatabase(env), host.sessionContainerRunHost(env));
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
    const { next, dueAt } = await settleAlarm(await this.deps(), cursor, this.reportError);
    await this.armFor(cursor.sessionId, next, dueAt);
  }
}
