/**
 * The runtime a session's agents work in: the run of the session's app this tab holds (`activeRun`).
 *
 * The app's own surface starts it (its auto-run is the run's one starter); this module finds it, asks for it, and waits.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { startPollLoop } from '@/hooks/usePolledResource';
import { activeRunFor, subscribeActiveRuns } from '@/lib/runTarget/activeRun';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { siteRunPhase } from '@/lib/workspace/siteRunRegistry';

/** The session's app, as the board hands it to the agents. */
export interface SessionAppRuntime {
  /** The project its run is published under; null: the session has no app yet. */
  projectKey: string | null;
  /** The app's object on the board: whose start failed, when it did. */
  siteId: string | null;
  /** Show the app. An app that is not running starts itself; with no app, this is where one is made. */
  open: () => void;
}

export interface SessionRuntime {
  /** This run of the app. A restarted app is a different runtime. */
  id: string;
  session: RunSession;
}

export class RuntimeNotStarted extends Error {
  constructor(readonly code: 'app_failed' | 'timed_out') {
    super(code);
    this.name = 'RuntimeNotStarted';
  }
}

const ids = new WeakMap<RunSession, string>();

function idOf(session: RunSession): string {
  let id = ids.get(session);
  if (!id) ids.set(session, (id = `web:${crypto.randomUUID()}`));
  return id;
}

/** The app's runtime, when this tab holds one that was not stopped. */
export function runningRuntime(projectKey: string | null): SessionRuntime | null {
  const session = projectKey ? activeRunFor(projectKey)?.session : undefined;
  return session && !session.stopped?.() ? { id: idOf(session), session } : null;
}

const CHECK_MS = 1_000;
/** An app that says "failed" this many checks in a row did not start: one that is being started again says so sooner. */
const FAILED_CHECKS = 3;
const RUNTIME_WAIT_MS = 300_000;

/** The app's runtime, started when there is none. Rejects with {@link RuntimeNotStarted}. */
export async function ensureRuntime(app: SessionAppRuntime, waitMs = RUNTIME_WAIT_MS): Promise<SessionRuntime> {
  const running = runningRuntime(app.projectKey);
  if (running) return running;
  app.open();
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + waitMs;
    let failed = 0;
    const end = (settle: () => void) => { watch.stop(); off(); settle(); };
    const check = () => {
      const started = runningRuntime(app.projectKey);
      if (started) end(() => resolve(started));
    };
    const off = subscribeActiveRuns(check);
    // The app goes on starting while its tab is in the background, so the wait does too.
    const watch = startPollLoop(() => {
      const phase = app.siteId ? siteRunPhase(app.siteId) : 'idle';
      failed = phase === 'failed' || phase === 'blocked' ? failed + 1 : 0;
      if (failed >= FAILED_CHECKS) end(() => reject(new RuntimeNotStarted('app_failed')));
      else if (Date.now() >= deadline) end(() => reject(new RuntimeNotStarted('timed_out')));
    }, { intervalMs: CHECK_MS, immediate: false, pauseWhenHidden: false });
  });
}

/** Hear the runtime come, go or be stopped. */
function subscribeRuntime(projectKey: string | null, listener: () => void): () => void {
  let offState: (() => void) | undefined;
  const follow = () => {
    offState?.();
    offState = (projectKey ? activeRunFor(projectKey) : undefined)?.session.onState(listener);
  };
  const off = subscribeActiveRuns(() => { follow(); listener(); });
  follow();
  return () => { off(); offState?.(); };
}

/** The id of the app's runtime while it is up, else null. */
export function useRuntimeId(projectKey: string | null): string | null {
  const store = useMemo(() => ({
    subscribe: (listener: () => void) => subscribeRuntime(projectKey, listener),
    get: () => runningRuntime(projectKey)?.id ?? null,
  }), [projectKey]);
  return useSyncExternalStore(store.subscribe, store.get, () => null);
}
