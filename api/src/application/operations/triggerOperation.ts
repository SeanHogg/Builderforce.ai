/**
 * triggerOperation — the ONE way a write or a read starts an `event` / `lazy` operation
 * (docs/specs/zero-cost-platform.md §3.1). Nothing runs on a clock, so the write that creates the
 * work (a webhook, a lane entry, a settle) or the read that needs it done calls this, and no site
 * hand-builds a `runOperation` call, a database client or a `waitUntil`.
 *
 *   • It never throws and never rejects: a failure is reported, because the caller's own request
 *     must not fail for background work.
 *   • The work is attached to the invocation (`ctx.waitUntil`, else the ambient request scope) so it
 *     outlives the response. With neither, the returned promise is the caller's to await.
 *   • An operation already running in this async context is never started again from inside its own
 *     body (a sweep that lands a ticket in a lane must not restart itself). Other operations are
 *     allowed: a workflow sweep settling a workflow starts `wf-gate`. Ordering between operations
 *     that must be sequential is the registry's `after`, never a trigger chain.
 *
 * `runOperation` and the database module are imported lazily: the registry imports every sweep, and
 * the sweeps import the sites that call this, so a static import would be a cycle.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { currentRequestScope, deferPastResponse } from '../shared/requestScope';
import type { OperationTrigger } from './operationRegistry';

const SOURCE = 'application/operations/triggerOperation.ts';

/** The keys of the operations whose bodies are running in this async context, outermost first. */
const running = new AsyncLocalStorage<readonly string[]>();

/** Run `work` as the body of operation `key` (called by `runOperation`). */
export function runInsideOperation<T>(key: string, work: () => T): T {
  return running.run([...(running.getStore() ?? []), key], work);
}

/** The operations whose bodies are running now, outermost first; empty outside one. */
export function runningOperationKeys(): readonly string[] {
  return running.getStore() ?? [];
}

/** What an invocation context offers: `ExecutionContext` and Hono's `c.executionCtx` both fit. */
export interface WaitUntilPort {
  waitUntil(task: Promise<unknown>): void;
}

export type TriggerKind = Extract<OperationTrigger, 'event' | 'lazy'>;

/**
 * Whether a trigger is too soon after the operation's last start. An operation declares its own
 * `minIntervalMs` (data on the registry entry), so a burst of webhooks or usage writes runs it once
 * per window instead of once per write. A never-run operation is never throttled.
 */
export function isThrottled(minIntervalMs: number | undefined, lastStartedAt: string | undefined, nowMs: number): boolean {
  if (minIntervalMs === undefined || lastStartedAt === undefined) return false;
  const last = Date.parse(lastStartedAt);
  return Number.isFinite(last) && nowMs - last < minIntervalMs;
}

/**
 * Start `key` (or each of `keys`, one after another on one database client) for `trigger`.
 * Returns the work's promise: ignore it on a request path, await it where the read wants the
 * result inline.
 */
export function triggerOperation(
  env: Env,
  ctx: WaitUntilPort | null | undefined,
  key: string | readonly string[],
  trigger: TriggerKind = 'event',
): Promise<void> {
  const active = runningOperationKeys();
  const keys = (typeof key === 'string' ? [key] : [...key]).filter((k) => !active.includes(k));
  // No database bound (a local/test env): there is nothing an operation could do, so nothing is loaded.
  if (keys.length === 0 || !env?.NEON_DATABASE_URL) return Promise.resolve();

  const task = (async () => {
    try {
      const [{ runOperation }, { buildDatabase }, { findOperation }, { readLastRuns }] = await Promise.all([
        import('./runOperation'),
        import('../../infrastructure/database/connection'),
        import('./operationRegistry'),
        import('./operationRunsRepository'),
      ]);
      const db = buildDatabase(env);
      const throttled = keys.some((k) => findOperation(k)?.minIntervalMs !== undefined);
      const lastRuns = throttled ? await readLastRuns(env, db) : null;
      const now = Date.now();
      for (const k of keys) {
        if (isThrottled(findOperation(k)?.minIntervalMs, lastRuns?.get(k)?.startedAt, now)) continue;
        await runOperation(k, { env, db, trigger });
      }
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'triggerOperation', level: 'warning', context: { keys, trigger } });
    }
  })();

  let attached = false;
  if (ctx) {
    try {
      ctx.waitUntil(task);
      attached = true;
    } catch (error) {
      // A context from a closed request refuses new work; the ambient scope or the caller takes it.
      reportCaughtError(error, { source: SOURCE, operation: 'triggerOperation:waitUntil', level: 'warning', context: { keys } });
    }
  }
  if (!attached) deferPastResponse(task);
  return task;
}

/**
 * {@link triggerOperation} for a read or write helper that carries no `env` (a table reader, a
 * challenge writer): the Worker's `env` comes from the ambient request scope. A no-op with no scope
 * (a test, a non-Worker caller).
 */
export function triggerOperationFromScope(key: string | readonly string[], trigger: TriggerKind = 'lazy'): Promise<void> {
  const env = currentRequestScope()?.env as Env | undefined;
  return env ? triggerOperation(env, undefined, key, trigger) : Promise.resolve();
}
