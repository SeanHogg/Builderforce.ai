/**
 * The runtime a session's agents work in: the run of the session's app this tab holds.
 *
 * An app with an application manifest publishes its run (`activeRun`). A plain app (an instant preview, a dev server) has no
 * such run: its site's phase (`siteRunRegistry`) is what says it is up, so the runtime stands on that.
 *
 * The app's own surface starts it; this module finds it, asks for it, and waits.
 */
import type { SessionRunRuntime } from '@builderforce/agent-workforce/session-run';
import { useMemo, useSyncExternalStore } from 'react';
import { startPollLoop } from '@/hooks/usePolledResource';
import { activeRunFor, subscribeActiveRuns } from '@/lib/runTarget/activeRun';
import { servicesPhase } from '@/lib/runTarget/runPhase';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { siteRunPhase, subscribeSiteRuns, type SiteRunPhase } from '@/lib/workspace/siteRunRegistry';

/** The session's app, as the board hands it to the agents. */
export interface SessionAppRuntime {
  /** The project its run is published under; null: the session has no app yet. */
  projectKey: string | null;
  /** The app's card on the board: whether it is up, and whose start failed, when it did. Cards copied from one another share a project, never a card. */
  siteId: string | null;
  /** What people call it. */
  title?: string;
  /** The app is of a kind with no live preview (a voice, a model): nothing in it can ever run an agent. */
  noPreview?: boolean;
  /** Show the app, and start it when it is not running; with no app, this is where one is made. `nothingToRun`: it has no files to start from. */
  open: (nothingToRun?: () => void) => void;
  /** Show where another app is made: one of a kind that can run an agent, next to one that cannot. */
  openNew?: () => void;
}

/** `id` is this run of the app. A restarted app is a different runtime. */
export type SessionRuntime = SessionRunRuntime;

/**
 * Why there is no runtime. `app_stopped`: its start ended before it was ready (stopped, or another app took the
 * runtime). `cancelled`: a person, or the board closing, gave the wait up.
 */
export type RuntimeRefusal = 'no_preview' | 'nothing_to_run' | 'app_failed' | 'app_stopped' | 'timed_out' | 'cancelled';

export class RuntimeNotStarted extends Error {
  constructor(readonly code: RuntimeRefusal) {
    super(code);
    this.name = 'RuntimeNotStarted';
  }
}

const newId = () => `web:${crypto.randomUUID()}`;
const ids = new WeakMap<RunSession, string>();

function idOf(session: RunSession): string {
  let id = ids.get(session);
  if (!id) ids.set(session, (id = newId()));
  return id;
}

/** One runtime for each stretch a plain app is up. */
const liveSites = new Map<string, SessionRuntime>();
/** What people call each site: a run's record names the app, never its card's id. */
const siteTitles = new Map<string, string>();

function siteRuntime(siteId: string, title?: string): SessionRuntime | null {
  if (title) siteTitles.set(siteId, title);
  if (siteRunPhase(siteId) !== 'live') return null;
  const known = liveSites.get(siteId);
  if (known) return known;
  let over = false;
  const listeners = new Set<() => void>();
  const runtime: SessionRuntime = {
    id: newId(),
    session: {
      services: () => [{ id: siteId, ...(siteTitles.has(siteId) && { label: siteTitles.get(siteId)! }), state: over ? 'stopped' : 'live' }],
      onState: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
      stopped: () => over,
    },
  };
  liveSites.set(siteId, runtime);
  const off = subscribeSiteRuns(() => {
    if (siteRunPhase(siteId) === 'live') return;
    // Once down it stays down: the app started again is another runtime.
    over = true;
    off();
    liveSites.delete(siteId);
    for (const listener of [...listeners]) listener();
  });
  return runtime;
}

/** The run this card's app published. A copy of the card holds the same project: its run is not this one's. */
function sessionOf(projectKey: string | null, siteId: string | null): RunSession | undefined {
  return projectKey ? activeRunFor(projectKey, siteId)?.session : undefined;
}

/** Where the app is in its life, read the way its own preview reads it. */
function appPhase(projectKey: string | null, siteId: string | null): SiteRunPhase {
  const session = sessionOf(projectKey, siteId);
  if (session) return session.stopped?.() ? 'idle' : servicesPhase(session.services());
  return siteId ? siteRunPhase(siteId) : 'idle';
}

/** The app's runtime, when this tab holds one that is ready: one still starting, or with a failed service, can host nobody. */
export function runningRuntime(projectKey: string | null, siteId: string | null = null, title?: string): SessionRuntime | null {
  const session = sessionOf(projectKey, siteId);
  if (session) return appPhase(projectKey, siteId) === 'live' ? { id: idOf(session), session } : null;
  return siteId ? siteRuntime(siteId, title) : null;
}

const CHECK_MS = 1_000;
/** An app that says "failed" this many checks in a row did not start: one that is being started again says so sooner. */
const FAILED_CHECKS = 3;
/** An app that was starting and is down again for this many checks is not coming up: a restart is down for less. */
const STOPPED_CHECKS = 3;
/** An app that said it has nothing to run, and still has not started by now: the board's code cards reach its files a moment after it opens. */
const EMPTY_CHECKS = 2;
const RUNTIME_WAIT_MS = 300_000;

/** The app's runtime, started when there is none. Rejects with {@link RuntimeNotStarted}; `signal` gives the wait up. */
export async function ensureRuntime(app: SessionAppRuntime, waitMs = RUNTIME_WAIT_MS, signal?: AbortSignal): Promise<SessionRuntime> {
  const { projectKey, siteId } = app;
  const running = runningRuntime(projectKey, siteId, app.title);
  if (running) return running;
  if (app.noPreview) throw new RuntimeNotStarted('no_preview');
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + waitMs;
    let failed = 0;
    let nothingToRun = false;
    let idle = 0;
    let wasStarting = false;
    let over = false;
    const offs: Array<() => void> = [];
    const end = (settle: () => void) => {
      if (over) return;
      over = true;
      for (const off of offs) off();
      settle();
    };
    const refuse = (code: RuntimeRefusal) => end(() => reject(new RuntimeNotStarted(code)));
    const cancel = () => refuse('cancelled');
    const noteStarting = () => { if (appPhase(projectKey, siteId) === 'starting') wasStarting = true; };
    offs.push(subscribeRuntime(projectKey, siteId, () => {
      const started = runningRuntime(projectKey, siteId, app.title);
      if (started) end(() => resolve(started));
      else noteStarting();
    }));
    // The app goes on starting while its tab is in the background, so the wait does too.
    const watch = startPollLoop(() => {
      const phase = appPhase(projectKey, siteId);
      failed = phase === 'failed' || phase === 'blocked' ? failed + 1 : 0;
      noteStarting();
      if (nothingToRun || wasStarting) idle = phase === 'idle' ? idle + 1 : 0;
      if (wasStarting && idle >= STOPPED_CHECKS) refuse('app_stopped');
      else if (!wasStarting && idle >= EMPTY_CHECKS) refuse('nothing_to_run');
      else if (failed >= FAILED_CHECKS) refuse('app_failed');
      else if (Date.now() >= deadline) refuse('timed_out');
    }, { intervalMs: CHECK_MS, immediate: false, pauseWhenHidden: false });
    offs.push(() => watch.stop(), () => signal?.removeEventListener('abort', cancel));
    signal?.addEventListener('abort', cancel);
    if (signal?.aborted) cancel();
    else app.open(() => { nothingToRun = true; });
  });
}

/** Hear the runtime come, go or be stopped. */
function subscribeRuntime(projectKey: string | null, siteId: string | null, listener: () => void): () => void {
  let offState: (() => void) | undefined;
  const follow = () => {
    offState?.();
    offState = sessionOf(projectKey, siteId)?.onState(listener);
  };
  const offRuns = subscribeActiveRuns(() => { follow(); listener(); });
  const offSites = subscribeSiteRuns(listener);
  follow();
  return () => { offRuns(); offSites(); offState?.(); };
}

/** The id of the app's runtime while it is up, else null. */
export function useRuntimeId(projectKey: string | null, siteId: string | null = null): string | null {
  const store = useMemo(() => ({
    subscribe: (listener: () => void) => subscribeRuntime(projectKey, siteId, listener),
    get: () => runningRuntime(projectKey, siteId)?.id ?? null,
  }), [projectKey, siteId]);
  return useSyncExternalStore(store.subscribe, store.get, () => null);
}
