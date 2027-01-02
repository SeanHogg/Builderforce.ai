/**
 * PLAY — the one verb that starts an app's manifest on the web: its services (the run), its schedules (the run's job
 * scheduler starts with it) and its workforce, whose grant review is the only thing a person must answer before the
 * agents work. After the Accept the team is kicked off on its objectives; nobody presses a second "Start".
 *
 * Every door calls this: the session bar's Run (`CanvasAppWorkspace`), `/launch` (`workspaceLaunch.ts`), the preview's
 * Agents view. The run itself is the host's (Studio's workspace application, the canvas App surface's runner); Play asks
 * for the workforce in the NEXT run the host publishes for the project (`requestPlay`), or in the run it holds
 * (`playWorkforce`).
 *
 * The launch and the kickoff-after-Accept are the run's workforce runtime capability (`createWorkforceRuntime`,
 * `@seanhogg/builderforce-webcontainers/agents`: `runtime.workforce_launch { start: true }`), reached through
 * `tabWorkforces.launchWorkforce` — the one launch path; nothing here launches or kicks off a team itself.
 */
import { activeRunFor, subscribeActiveRuns } from '@/lib/runTarget/activeRun';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { launchWorkforce, type LaunchedWorkforce } from '@/lib/workforce/tabWorkforces';

/**
 * How Play went for the workforce:
 * - `review`   launched; it waits for a person to accept its grants, and starts on its objectives once they do
 * - `active`   launched and working (or kicked off)
 * - `declined` its grants were declined, or it could not start after the Accept: nothing runs
 * - `no-model` the manifest declares agents but no `ai` resource for them to think with
 * - `no-agents` the run carries no agents (its manifest declares none)
 */
export type PlayOutcome =
  | { status: 'review' | 'active'; launched: LaunchedWorkforce; already: boolean }
  | { status: 'declined'; launched: LaunchedWorkforce; already: boolean }
  | { status: 'no-model' | 'no-agents' };

/** Launch the project's workforce in `session` (idempotent) and start it on its objectives once its grants are accepted. */
export async function playWorkforce(projectId: string, session: RunSession): Promise<PlayOutcome> {
  const result = await launchWorkforce(projectId, session, { start: true });
  if (!result.ok) return { status: result.code === 'no-model' ? 'no-model' : 'no-agents' };
  const { launched: held, already } = result;
  const gate = held.grants;
  if (gate && !gate.active()) {
    const state = gate.state();
    if (state === 'declined' || state === 'failed') return { status: 'declined', launched: held, already };
    return { status: state === 'pending' ? 'review' : 'active', launched: held, already };
  }
  return { status: 'active', launched: held, already };
}

/** How long a requested Play waits for the host to publish the project's run (install and first start included). */
export const PLAY_RUN_WAIT_MS = 300_000;

export interface PlayRequest {
  /** Resolves with the Play's outcome once the run is published, or undefined when none was before the wait ended (or it was cancelled). */
  played: Promise<PlayOutcome | undefined>;
  cancel: () => void;
}

export interface PlayOptions {
  waitMs?: number;
  acceptHeld?: boolean;
  /** The board's card being played. Another card of the same project has its own run, which this Play never takes. */
  siteId?: string;
}

/**
 * Play the project's NEXT run: the one the host publishes after this call (a run already published before it is the
 * one being replaced, unless `acceptHeld`). The caller then starts the run its own way.
 */
export function requestPlay(projectId: string, { waitMs = PLAY_RUN_WAIT_MS, acceptHeld = false, siteId }: PlayOptions = {}): PlayRequest {
  const before = acceptHeld ? undefined : activeRunFor(projectId, siteId)?.session;
  let settle!: (outcome: PlayOutcome | undefined) => void;
  const played = new Promise<PlayOutcome | undefined>((resolve) => { settle = resolve; });
  let done = false;
  const finish = (outcome: Promise<PlayOutcome | undefined> | undefined) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    off();
    if (outcome) void outcome.then(settle, () => settle(undefined));
    else settle(undefined);
  };
  const check = () => {
    const run = activeRunFor(projectId, siteId);
    if (run && run.session !== before) finish(playWorkforce(projectId, run.session));
  };
  const off = subscribeActiveRuns(check);
  const timer = setTimeout(() => finish(undefined), waitMs);
  check();
  return { played, cancel: () => finish(undefined) };
}

/** A Play in progress: its workforce outcome (`played`), and what the host's start answered (`started`). */
export interface PlaySession<T> extends PlayRequest {
  started: Promise<T>;
}

/**
 * PLAY THE PROJECT — the ONE entry every door calls (the session bar's Run, `/launch`, the preview's Agents button, an
 * agent's desk in the room): ask for the workforce in the run the host publishes (`requestPlay`), then let the host start
 * it (`startRun`). A run already up and current is played as it is (`acceptHeld`, with a `startRun` that starts nothing).
 * A start that throws cancels the request; one that declines in its own words is the caller's to `cancel`.
 */
export function playSession<T = unknown>(
  projectId: string,
  startRun: () => T | Promise<T>,
  options: PlayOptions = {},
): PlaySession<T> {
  const play = requestPlay(projectId, options);
  let started: Promise<T>;
  try {
    started = Promise.resolve(startRun());
  } catch (error) {
    started = Promise.reject(error);
  }
  started.catch(() => play.cancel());
  return { ...play, started };
}
