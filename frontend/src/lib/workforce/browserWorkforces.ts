/**
 * The workforces THIS TAB runs, by project: a manifest's agents (`agents`, `capabilities.workforce`) provisioned
 * inside the project's browser run — the web Studio's `/launch`. Each run has ONE workforce runtime
 * (`createWorkforceRuntime` over the Builderforce engine, `browserWorkforceEngine`; `RunSession.workforce`, else built here
 * from `RunSession.workforceHost`): it owns launch, kickoff after the grants, stop and the `runtime.workforce_*` tools.
 * What this module keeps is the tab's PROJECTION of it — the workforce launched per project, for the UI — bound to the
 * run it was launched in: when that run stops, its workforce stops with it.
 *
 * Launched by a person (the preview's Agents view) or by an agent (`runtime.workforce_launch`, `workforceTools.ts`);
 * either way the Agent World (`components/workforce/AgentWorldView`) shows it, and only a person approves what it
 * asks to do. The workforce itself — gates, spend cap, checkpoints, the relay transport — is
 * `@builderforce/agent-workforce/browser`, shared with the VS Code launcher; nothing here restates it.
 */
import type { GrantGate, Workforce, WorkforceOrg } from '@builderforce/agent-workforce';
import type { BrowserWorkforceServices, ManifestFollower } from '@builderforce/agent-workforce/browser';
import { recordedFailure } from '@/lib/reportError';
import type { RunSession, RunWorkforceRuntime, WorkforceHostServices } from '@/lib/runTarget/runTarget';
import { workforceCanvasPort } from '@/lib/canvas/agentCanvasTools';

export interface LaunchedWorkforce {
  projectId: string;
  session: RunSession;
  org: WorkforceOrg;
  workforce: Workforce;
  /** The grant review's gate (AVR-16): present while the workforce was launched to wait for a person's Accept. */
  grants?: GrantGate;
  /** Stops following the run's manifest (set while the run's manifest is watched). */
  unwatch?: () => void;
}

export type WorkforceLaunch =
  | { ok: true; launched: LaunchedWorkforce; already: boolean }
  /** `not-declared`: the run's manifest has no agents (or the run cannot host them). `no-model`: agents but no `ai` resource. */
  | { ok: false; code: 'not-declared' | 'no-model' };

const launched = new Map<string, LaunchedWorkforce>();
const launching = new Map<string, Promise<WorkforceLaunch>>();
/** A project's workforce that is stopping: its final checkpoint save is still in flight. A relaunch waits for it, or it would recover an older checkpoint and then be overwritten by the predecessor's last save (charges lost). */
const stopping = new Map<string, Promise<void>>();
/** A manifest watch (subscribed before a launch) the projection takes when the workforce appears. */
interface ManifestWatch {
  follower: ManifestFollower;
  unwatch: () => void;
}
const pendingWatches = new Map<string, ManifestWatch>();
/** The runtime each projected workforce belongs to (what `stopWorkforce` stops). */
const owners = new WeakMap<LaunchedWorkforce, RunWorkforceRuntime>();
/** The runtime built here for a run whose target set none (`RunSession.workforce`). */
const built = new WeakMap<RunSession, Promise<RunWorkforceRuntime>>();
/** The runtimes whose launches and stops this tab already projects. */
const followed = new WeakSet<RunWorkforceRuntime>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** The workforce launched for a project in this tab, if any. */
export function workforceFor(projectId: string): LaunchedWorkforce | undefined {
  return launched.get(projectId);
}

/** Every workforce launched in this tab. */
export function launchedWorkforces(): LaunchedWorkforce[] {
  return [...launched.values()];
}

/** Hear every launch and stop. Returns the unsubscribe. */
export function subscribeWorkforces(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether a run can host its app's agents (its manifest declares some). */
export function runDeclaresAgents(session: RunSession | null | undefined): boolean {
  return session?.workforce !== undefined || typeof session?.workforceHost === 'function';
}

/** A run with no services (an agents-only app) is stopped only when its session says so. */
export const runStopped = (session: RunSession): boolean => {
  if (session.stopped?.()) return true;
  const services = session.services();
  return services.length > 0 && services.every((service) => service.state === 'stopped');
};

/**
 * A run's workforce runtime over its services port: the Builderforce engine, with what THIS TAB adds to the port — the
 * canvas open here (Agent World phase E: granted `canvas.*` tools, once a person accepted the grants) and, when the run
 * gives no host fetch, the page's own fetch of the manifest's declared live-source hosts (the page's CSP allows https).
 */
export async function createRunWorkforce(services: () => Promise<WorkforceHostServices>): Promise<RunWorkforceRuntime> {
  const [{ createWorkforceRuntime }, { browserWorkforceEngine, pageFetchSource }] = await Promise.all([
    import('@seanhogg/builderforce-webcontainers/agents'),
    import('@builderforce/agent-workforce/browser'),
  ]);
  const runtime: RunWorkforceRuntime = createWorkforceRuntime({
    engine: browserWorkforceEngine,
    services: async () => {
      const port = await services();
      const extended: BrowserWorkforceServices = {
        ...port,
        canvas: workforceCanvasPort(() => {
          const grants = runtime.current()?.grants;
          return !grants || grants.active();
        }),
        fetchSource: port.fetchSource ?? pageFetchSource(port.manifest),
      };
      return extended as WorkforceHostServices;
    },
  });
  return runtime;
}

/** The run's runtime: the target's own (`RunSession.workforce`), else one built here from its `workforceHost`. */
function runtimeOf(session: RunSession): Promise<RunWorkforceRuntime> | undefined {
  if (session.workforce) return Promise.resolve(session.workforce);
  if (typeof session.workforceHost !== 'function') return undefined;
  let made = built.get(session);
  if (!made) {
    made = createRunWorkforce(() => session.workforceHost!());
    built.set(session, made);
  }
  return made;
}

/** Project `runtime`'s launches and stops as the project's launched workforce; its run stopping stops it. */
function follow(projectId: string, session: RunSession, runtime: RunWorkforceRuntime): void {
  if (followed.has(runtime)) return;
  followed.add(runtime);
  let offRun: (() => void) | undefined;
  const sync = () => {
    const held = runtime.current();
    const entry = launched.get(projectId);
    if (held) {
      if (entry && owners.get(entry) === runtime && entry.workforce === held.workforce) return;
      const next: LaunchedWorkforce = { projectId, session, org: held.org, workforce: held.workforce, ...(held.grants ? { grants: held.grants } : {}) };
      const watch = pendingWatches.get(projectId);
      if (watch) {
        pendingWatches.delete(projectId);
        // The baseline is what the workforce was BUILT with; an edit that arrived while it started is applied now.
        watch.follower.attach(held.workforce, held.org.budget);
        next.unwatch = watch.unwatch;
      }
      launched.set(projectId, next);
      owners.set(next, runtime);
      // The workforce lives in its run: when the run stops (a new start, the editor taking the runtime), it stops too.
      offRun ??= session.onState(() => {
        if (!runtime.current() || !runStopped(session)) return;
        offRun?.();
        offRun = undefined;
        void trackStop(projectId, runtime.stop('The app stopped.')).catch(recordedFailure('Stopping the workforce', false));
      });
    } else {
      offRun?.();
      offRun = undefined;
      if (!entry || owners.get(entry) !== runtime) return;
      entry.unwatch?.();
      launched.delete(projectId);
    }
    notify();
  };
  runtime.subscribe(sync);
  sync();
}

/** The run's workforce runtime (its launches and stops projected here), or none when the run cannot host agents. */
export async function workforceRuntimeFor(projectId: string, session: RunSession): Promise<RunWorkforceRuntime | undefined> {
  const runtime = await runtimeOf(session);
  if (runtime) follow(projectId, session, runtime);
  return runtime;
}

/** Before a launch in `session`: a workforce still bound to an earlier run of the project is stopped first. */
export async function workforceRuntimeForLaunch(projectId: string, session: RunSession): Promise<RunWorkforceRuntime | undefined> {
  const held = launched.get(projectId);
  if (held && held.session !== session) await stopWorkforce(projectId, 'The app was started again.');
  return workforceRuntimeFor(projectId, session);
}

/** Stop a project's workforce (cancel its work, decline what waits) and forget it. */
export async function stopWorkforce(projectId: string, reason: string): Promise<boolean> {
  const held = launched.get(projectId);
  if (!held) return false;
  launched.delete(projectId);
  held.unwatch?.();
  notify();
  const runtime = owners.get(held);
  await trackStop(projectId, runtime ? runtime.stop(reason) : held.workforce.stop(reason));
  return true;
}

/** Remember a stop in flight, so a relaunch of the project waits for its final checkpoint save (and still sees a stop's failure). */
function trackStop(projectId: string, stop: Promise<unknown>): Promise<unknown> {
  const finished: Promise<void> = stop.then(() => undefined, () => undefined).finally(() => {
    if (stopping.get(projectId) === finished) stopping.delete(projectId);
  });
  stopping.set(projectId, finished);
  return stop;
}

/** Follow the run's manifest budget: a follower subscribed now, and the function that stops listening. */
async function watchManifestOf(session: RunSession): Promise<ManifestWatch | undefined> {
  if (typeof session.watchManifest !== 'function') return undefined;
  const { createManifestFollower } = await import('@builderforce/agent-workforce/browser');
  const follower = createManifestFollower(recordedFailure('Applying the edited workforce budget', undefined));
  const unwatch = session.watchManifest(follower, recordedFailure('Reading the edited manifest', undefined));
  return { follower, unwatch };
}

/**
 * Launch the app's workforce in its run — or report the one already launched there (idempotent). A workforce still
 * bound to an earlier run of the project is stopped first. Without `start`, nothing runs until someone gives it work;
 * with `start` (Play), the run's runtime kicks an idle team off on its objectives — after the grants are accepted when a
 * review waits (`runtime.workforce_launch { start: true }`).
 */
export async function launchWorkforce(projectId: string, session: RunSession, options: { start?: boolean } = {}): Promise<WorkforceLaunch> {
  const held = launched.get(projectId);
  if (held?.session === session && !options.start) return { ok: true, launched: held, already: true };
  // One launch at a time per project: a second caller shares it (a `start` caller runs after it, to kick the team off).
  const pending = launching.get(projectId);
  if (pending && !options.start) return pending;
  const started: Promise<WorkforceLaunch> = (async () => {
    if (pending) await pending.catch(() => undefined);
    return launchInRuntime(projectId, session, options);
  })().finally(() => {
    if (launching.get(projectId) === started) launching.delete(projectId);
  });
  launching.set(projectId, started);
  return started;
}

async function launchInRuntime(projectId: string, session: RunSession, options: { start?: boolean }): Promise<WorkforceLaunch> {
  const runtime = await workforceRuntimeForLaunch(projectId, session);
  if (!runtime) return { ok: false, code: 'not-declared' };
  // A predecessor stopped elsewhere (its run ended) may still be saving: its last state lands before this launch reads the checkpoint.
  await stopping.get(projectId);
  // Subscribed BEFORE the workforce starts (a budget edited while it starts, or while it waits on its grants, is kept and
  // applied once it is up), and a slow read of an older save never overwrites a newer one (`manifestFollower.ts`).
  const fresh = launched.get(projectId)?.session !== session;
  const watch = fresh ? await watchManifestOf(session) : undefined;
  if (watch) pendingWatches.set(projectId, watch);
  try {
    const started = await runtime.launch(options.start ? { start: true } : {});
    if (!started.ok) return { ok: false, code: started.code };
    const entry = launched.get(projectId);
    // Stopped (or replaced) while it launched: nothing of this launch is held.
    if (!entry || entry.workforce !== started.session.workforce) return { ok: false, code: 'not-declared' };
    return { ok: true, launched: entry, already: started.already };
  } finally {
    // A watch the projection did not take (the launch failed, was declined or was already up) stops following.
    if (watch && pendingWatches.get(projectId) === watch) {
      pendingWatches.delete(projectId);
      watch.unwatch();
    }
  }
}
