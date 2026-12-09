/**
 * `/launch` over a WEB workspace (Studio, or the canvas app with a code workspace): the web's counterpart of the desktop
 * launcher. It brings the app's browser run up to date and, when the manifest declares agents, launches the workforce in
 * it — the same use cases the agent tools run (`restartRunForAgents`, `launchWorkforce`), never a second path. Nothing the
 * agents do starts here: the Agent World's grant review waits for the person ("Accept and activate", then "Start the
 * workforce"), in the preview's Agents tab or at an agent's desk in the 3D room.
 *
 * Who starts a run that is not up is the HOST's (`startRun`): Studio asks its workspace application, the canvas shows the
 * app's App surface so its auto-run starts it (one owner, no race with `useAutoRun`). This module then waits for the run
 * to be published in this tab (`activeRun`).
 *
 * `/launch stop` stops the workforce and the run; the desktop-only choices (`external`, `trust`, an environment or a path)
 * are answered with why not.
 */
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { LAUNCH_STOP } from '@builderforce/composer-commands';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { activeRunFor, subscribeActiveRuns, type ActiveRun } from '@/lib/runTarget/activeRun';
import { restartableRunFor, restartRunForAgents, stopRestartableRun } from '@/lib/runTarget/runRestarts';
import { launchWorkforce, runDeclaresAgents, stopWorkforce, workforceFor } from '@/lib/workforce/browserWorkforces';
import { manifestFilesDeclareAgents } from '@/lib/workforce/workforceTools';
import { readStoreFiles } from './readStoreFiles';
import type { WorkspaceFileStore } from './workspaceFileStore';

/** How a host's start went: started (the run is published), opening (its surface starts it), or declined with a reason. */
export type WorkspaceRunStart =
  | { status: 'started' }
  | { status: 'opening' }
  /** `code`: a run decline code (`RunDeclineCode`) or the application's (`checksFailed`); `detail`: the runtime's own words. */
  | { status: 'declined'; code: string; detail?: string };

/** What a workspace application's `start()` answered, as a `WorkspaceRunStart` (Studio's `startRun`). */
export function applicationRunStart(
  result: { ok: true } | { ok: false; code: string; detail?: string; declined?: ReadonlyArray<{ code: string; detail?: string }> },
): WorkspaceRunStart {
  if (result.ok) return { status: 'started' };
  const detail = result.declined?.[0]?.detail ?? result.detail;
  return { status: 'declined', code: result.code, ...(detail ? { detail } : {}) };
}

/** The sentences `/launch` says on the web (`composerCommands.launch.*`, `agentWorkforce.noModel`). */
export interface WebLaunchText {
  started: (app: string) => string;
  restarted: (app: string) => string;
  declined: (app: string, code: string, detail?: string) => string;
  restartFailed: (app: string) => string;
  pending: (app: string) => string;
  inPreview: (app: string) => string;
  noManifest: (app: string) => string;
  launched: (count: number) => string;
  alreadyLaunched: string;
  review: string;
  active: string;
  noModel: string;
  stopped: (app: string) => string;
  nothingToStop: (app: string) => string;
  notOnWeb: (choice: string) => string;
}

export interface WorkspaceLaunchDeps {
  store: WorkspaceFileStore;
  /** The app's display name. */
  name: string;
  /** Start the app's run when this tab holds none (`WorkspaceRunStart`). */
  startRun: () => Promise<WorkspaceRunStart>;
  text: WebLaunchText;
  /** How long to wait for a run its surface is starting (install included). */
  waitMs?: number;
}

/** A run whose surface is opening starts after the surface mounts, the auto-run's debounce, and the browser install. */
export const LAUNCH_RUN_WAIT_MS = 120_000;

type ComposerCommandReply = Awaited<ReturnType<ComposerCommandExecutor>>;

const info = (lines: string[]): ComposerCommandReply => ({ kind: 'text', tone: 'info', lines });
const failure = (lines: string[]): ComposerCommandReply => ({ kind: 'text', tone: 'error', lines });

/** The project's run once this tab publishes it, or undefined after `ms`. */
export function waitForActiveRun(projectId: string, ms: number): Promise<ActiveRun | undefined> {
  const held = activeRunFor(projectId);
  if (held) return Promise.resolve(held);
  return new Promise((resolve) => {
    const done = (run: ActiveRun | undefined) => {
      clearTimeout(timer);
      off();
      resolve(run);
    };
    const off = subscribeActiveRuns(() => {
      const run = activeRunFor(projectId);
      if (run) done(run);
    });
    const timer = setTimeout(() => done(undefined), ms);
  });
}

export function workspaceLaunchExecutor({ store, name, startRun, text, waitMs = LAUNCH_RUN_WAIT_MS }: WorkspaceLaunchDeps): ComposerCommandExecutor {
  const projectId = String(store.id);

  async function stop(): Promise<ComposerCommandReply> {
    const workforce = await stopWorkforce(projectId, 'Stopped with /launch stop.');
    const run = await stopRestartableRun(projectId);
    return info([workforce || run ? text.stopped(name) : text.nothingToStop(name)]);
  }

  /** The run up to date: restarted when this tab holds it (unless its workforce is launched), else started by the host. */
  async function currentRun(lines: string[]): Promise<ComposerCommandReply | ActiveRun> {
    const held = activeRunFor(projectId);
    if (held) {
      // Already launched, already carrying the agents (started after they were declared), or not ours to restart.
      if (workforceFor(projectId)?.session === held.session || runDeclaresAgents(held.session) || !restartableRunFor(projectId)) return held;
      if ((await restartRunForAgents(projectId)) !== 'restarted') return failure([text.restartFailed(name)]);
      lines.push(text.restarted(name));
      return activeRunFor(projectId) ?? failure([text.restartFailed(name)]);
    }
    const start = await startRun();
    if (start.status === 'declined') return failure([text.declined(name, start.code, start.detail)]);
    const run = await waitForActiveRun(projectId, waitMs);
    if (!run) return info([text.pending(name)]);
    lines.push(text.started(name));
    return run;
  }

  return async (args) => {
    const choice = typeof args.environment === 'string' ? args.environment.trim() : '';
    if (choice === LAUNCH_STOP) return stop();
    if (choice) return info([text.notOnWeb(choice)]);

    const { files } = await readStoreFiles(store, (path) => MANIFEST_READ_PATHS.includes(path));
    // No manifest: nothing to launch beyond the preview, which starts by itself.
    if (Object.keys(files).length === 0) return info([text.noManifest(name)]);
    const declares = manifestFilesDeclareAgents(files);

    const lines: string[] = [];
    const run = await currentRun(lines);
    if (!('session' in run)) return run;
    if (!declares) return info([...lines, text.inPreview(name)]);

    const launched = await launchWorkforce(projectId, run.session);
    if (!launched.ok) return failure([...lines, launched.code === 'no-model' ? text.noModel : text.restartFailed(name)]);
    const { launched: held, already } = launched;
    const waiting = held.grants !== undefined && !held.grants.active() && held.grants.state() === 'pending';
    return info([
      ...lines,
      already ? text.alreadyLaunched : text.launched(held.org.agents.length),
      waiting ? text.review : text.active,
    ]);
  };
}
