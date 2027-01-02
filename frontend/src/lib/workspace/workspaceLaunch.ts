/**
 * `/launch` over a WEB workspace (Studio, or the canvas app with a code workspace): the web's counterpart of the desktop
 * launcher, and an alias of PLAY (`workspacePlay.ts`): it brings the app's browser run up to date and plays it — the
 * workforce is launched in it, waits for the person's grant review (in the preview's Agents tab, at an agent's desk in
 * the 3D room, or as the Chat says), and starts on its objectives once accepted. The same use case the session bar's Run
 * and the Agents view call; no second launch path.
 *
 * Who starts a run that is not up is the HOST's (`startRun`): Studio asks its workspace application, the canvas shows the
 * app's App surface and asks its card to run (one owner: the card's workspace). Play then takes the run the host
 * publishes (`playSession`); a run its surface is still starting is said to be starting, and its agents launch when it is up.
 *
 * `/launch stop` stops the workforce and the run; the desktop-only choices (`external`, `trust`, an environment or a path)
 * are answered with why not.
 */
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { LAUNCH_STOP } from '@builderforce/composer-commands';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { activeRunFor } from '@/lib/runTarget/activeRun';
import { restartableRunFor, restartRunForAgents, stopRestartableRun } from '@/lib/runTarget/runRestarts';
import { cardWorkforceFor } from '@/lib/workforce/cardWorkforce';
import { runDeclaresAgents, runStopped, stopWorkforce } from '@/lib/workforce/tabWorkforces';
import { manifestFilesDeclareAgents } from '@builderforce/agent-workforce';
import { readStoreFiles } from './readStoreFiles';
import { playSession, type PlayOutcome } from './workspacePlay';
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
  /** The workforce's grants were declined (or it could not start after the Accept): nothing runs. */
  grantsDeclined: string;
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
  /** How long Play waits for the host to publish the run (`PLAY_RUN_WAIT_MS` by default). */
  waitMs?: number;
  /** The board's card the command is about: another card of the same project keeps its own run and agents. */
  siteId?: string;
}

type ComposerCommandReply = Awaited<ReturnType<ComposerCommandExecutor>>;

const info = (lines: string[]): ComposerCommandReply => ({ kind: 'text', tone: 'info', lines });
const failure = (lines: string[]): ComposerCommandReply => ({ kind: 'text', tone: 'error', lines });

/** How bringing the run up went: the lines it says, and whether its surface is still starting it; or the reply that ends `/launch`. */
type RunStep = { ok: true; lines: string[]; opening: boolean } | { ok: false; reply: ComposerCommandReply };

/** What `/launch` says after Play: the lines so far, then how the workforce came out. */
function playReply(lines: string[], outcome: PlayOutcome, name: string, text: WebLaunchText): ComposerCommandReply {
  if (outcome.status === 'no-model') return failure([...lines, text.noModel]);
  if (!('launched' in outcome)) return failure([...lines, text.restartFailed(name)]);
  const { launched, already } = outcome;
  const head = already ? text.alreadyLaunched : text.launched(launched.org.agents.length);
  const tail = outcome.status === 'declined' ? text.grantsDeclined : outcome.status === 'review' ? text.review : text.active;
  return info([...lines, head, tail]);
}

export function workspaceLaunchExecutor({ store, name, startRun, text, waitMs, siteId }: WorkspaceLaunchDeps): ComposerCommandExecutor {
  const projectId = String(store.id);

  async function stop(): Promise<ComposerCommandReply> {
    const ours = siteId === undefined || cardWorkforceFor(projectId, siteId) !== undefined;
    const workforce = ours && (await stopWorkforce(projectId, 'Stopped with /launch stop.'));
    const run = await stopRestartableRun(projectId, siteId);
    return info([workforce || run ? text.stopped(name) : text.nothingToStop(name)]);
  }

  /**
   * PLAY (`playSession`), with the run brought up to date first: a held run already carrying the agents (or not ours to
   * restart) is played as it is; one that predates them, or has stopped, is restarted so it reads the manifest; with none,
   * the host starts it.
   */
  async function play(declares: boolean): Promise<ComposerCommandReply> {
    const held = activeRunFor(projectId, siteId);
    const up = held !== undefined && !runStopped(held.session);
    const restarts = held !== undefined && restartableRunFor(projectId, siteId) !== undefined;
    const current = up && (cardWorkforceFor(projectId, siteId)?.session === held.session || runDeclaresAgents(held.session) || !restarts);
    const bringUp = async (): Promise<RunStep> => {
      if (current) return { ok: true, lines: [], opening: false };
      if (restarts) {
        return (await restartRunForAgents(projectId, siteId)) === 'restarted'
          ? { ok: true, lines: [text.restarted(name)], opening: false }
          : { ok: false, reply: failure([text.restartFailed(name)]) };
      }
      const start = await startRun();
      if (start.status === 'declined') return { ok: false, reply: failure([text.declined(name, start.code, start.detail)]) };
      return { ok: true, lines: start.status === 'started' ? [text.started(name)] : [], opening: start.status === 'opening' };
    };
    if (!declares) {
      const step = await bringUp();
      return step.ok ? info([...step.lines, text.inPreview(name)]) : step.reply;
    }
    const session = playSession(projectId, bringUp, { waitMs, acceptHeld: current, ...(siteId !== undefined && { siteId }) });
    const step = await session.started;
    if (!step.ok) {
      session.cancel();
      return step.reply;
    }
    // Its surface is still starting it: Play stands, so the agents launch (and Chat says their review) once it is up.
    if (step.opening) return info([text.pending(name)]);
    const outcome = await session.played;
    if (outcome) return playReply(step.lines, outcome, name, text);
    return current || restarts ? failure([text.restartFailed(name)]) : info([text.pending(name)]);
  }

  return async (args) => {
    const choice = typeof args.environment === 'string' ? args.environment.trim() : '';
    if (choice === LAUNCH_STOP) return stop();
    if (choice) return info([text.notOnWeb(choice)]);

    const { files } = await readStoreFiles(store, (path) => MANIFEST_READ_PATHS.includes(path));
    // No manifest: nothing to launch beyond the preview, which starts by itself.
    if (Object.keys(files).length === 0) return info([text.noManifest(name)]);
    const declares = manifestFilesDeclareAgents(files, MANIFEST_READ_PATHS);
    return play(declares);
  };
}
