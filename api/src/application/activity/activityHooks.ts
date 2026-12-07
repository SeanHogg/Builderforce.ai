/**
 * Listener port for the activity log: what else happens when an event is written or
 * the timeline is read.
 *
 * `activityLog.ts` is on the published-site Worker's import graph (siteStaticServe ->
 * siteAbSplit -> marketing/experimentation -> activityLog), and that Worker must not
 * reach the operations engine. So the log does not call `triggerOperation` itself: it
 * notifies the listeners registered here, and only the API Worker's composition root
 * (`index.ts`, via `registerActivityOperationHooks`) registers any. The sites Worker
 * registers nothing, so a write there only appends the row.
 *
 * Listeners are best-effort and fire-and-forget: a listener that throws or rejects is
 * reported, never propagated, because an audit write or a read must not fail on it.
 */
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';

export type ActivityListener = (env: Env) => void | Promise<void>;

const recordedListeners: ActivityListener[] = [];
const readListeners: ActivityListener[] = [];

/** Run after an activity row is appended (and the read cache bumped). Returns an unregister function. */
export function onActivityRecorded(listener: ActivityListener): () => void {
  return add(recordedListeners, listener);
}

/** Run when the activity timeline is read. Returns an unregister function. */
export function onActivityRead(listener: ActivityListener): () => void {
  return add(readListeners, listener);
}

export function notifyActivityRecorded(env: Env): void {
  notify(recordedListeners, env, 'notifyActivityRecorded');
}

export function notifyActivityRead(env: Env): void {
  notify(readListeners, env, 'notifyActivityRead');
}

function add(list: ActivityListener[], listener: ActivityListener): () => void {
  list.push(listener);
  return () => {
    const at = list.indexOf(listener);
    if (at >= 0) list.splice(at, 1);
  };
}

function notify(list: readonly ActivityListener[], env: Env, operation: string): void {
  for (const listener of [...list]) {
    const fail = (error: unknown): void => reportCaughtError(error, {
      source: 'application/activity/activityHooks.ts',
      operation,
      level: 'warning',
    });
    try {
      void Promise.resolve(listener(env)).catch(fail);
    } catch (error) {
      fail(error);
    }
  }
}
