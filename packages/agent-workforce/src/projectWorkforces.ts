/**
 * The workforces a TAB runs, by project (Agent World convergence D5): the ONE launch registry. A manifest's agents are
 * provisioned inside the project's run — the web Studio's `/launch`, the Play button, an agent's
 * `runtime.workforce_launch` — and every one of those goes through {@link ProjectWorkforces.launch}. Each run has ONE
 * workforce runtime ({@link createManifestWorkforceRuntime}): it owns launch, kickoff after the grants, stop and the
 * `runtime.workforce_*` tools. What this registry keeps is the tab's PROJECTION of it — the workforce launched per project,
 * for the UI — bound to the run it was launched in: when that run stops, its workforce stops with it.
 *
 * The host (the web tab) injects what is its own: how a run that holds no runtime gets one, and where a failure is
 * recorded. The workforce itself — gates, spend cap, checkpoints, the relay transport — is this package's, shared with the
 * VS Code launcher; nothing here restates it.
 */
import type { WorkforceHostServices } from "@seanhogg/builderforce-webcontainers/agents";
import type { Workforce } from "./workforce.js";
import type { WorkforceOrg } from "./org.js";
import type { GrantGate } from "./grants.js";
import type { ManifestFollower } from "./manifestFollower.js";
import { bindManifestFollower, type BrowserWorkforceRuntime } from "./manifestWorkforce.js";

/** What a registry needs of a run (structurally the web's `RunSession`). */
export interface WorkforceRun {
  services(): ReadonlyArray<{ state: string }>;
  /** A run with no services (an agents-only app) is stopped only when its run says so. */
  stopped?(): boolean;
  onState(listener: () => void): () => void;
  /** The run's own workforce runtime, when its target hosts the agents. */
  workforce?: BrowserWorkforceRuntime | undefined;
  /** The services port a workforce runs on; present when the run's manifest declares agents. */
  workforceHost?(): Promise<WorkforceHostServices>;
  /** Hear the run's manifest change; returns the unsubscribe. */
  watchManifest?(listener: ManifestFollower, onError: (error: unknown) => void): () => void;
}

export interface LaunchedWorkforce<Run extends WorkforceRun = WorkforceRun> {
  projectId: string;
  session: Run;
  org: WorkforceOrg;
  workforce: Workforce;
  /** The grant review's gate (AVR-16): present while the workforce was launched to wait for a person's Accept. */
  grants?: GrantGate;
  /** Stops following the run's manifest (set while the run's manifest is watched). */
  unwatch?: () => void;
}

export type WorkforceLaunch<Run extends WorkforceRun = WorkforceRun> =
  | { ok: true; launched: LaunchedWorkforce<Run>; already: boolean }
  /** `not-declared`: the run's manifest has no agents (or the run cannot host them). `no-model`: agents but no `ai` resource. */
  | { ok: false; code: "not-declared" | "no-model" };

export interface ProjectWorkforcesDeps<Run extends WorkforceRun> {
  /** The runtime for a run whose target set none (`run.workforce`): built from its `workforceHost`. */
  createRuntime(run: Run): Promise<BrowserWorkforceRuntime>;
  /** A failure handler that RECORDS why (`what` names the step); the registry never swallows one. */
  onError(what: string): (error: unknown) => void;
}

export interface ProjectWorkforces<Run extends WorkforceRun> {
  /** The workforce launched for a project in this tab, if any. */
  workforceFor(projectId: string): LaunchedWorkforce<Run> | undefined;
  /** Every workforce launched in this tab. */
  launchedWorkforces(): LaunchedWorkforce<Run>[];
  /** Hear every launch and stop. Returns the unsubscribe. */
  subscribeWorkforces(listener: () => void): () => void;
  /** Whether a run can host its app's agents (its manifest declares some). */
  runDeclaresAgents(run: Run | null | undefined): boolean;
  /** Whether a run is stopped (a run with no services is stopped only when its run says so). */
  runStopped(run: Run): boolean;
  /** The run's workforce runtime (its launches and stops projected here), or none when the run cannot host agents. */
  workforceRuntimeFor(projectId: string, run: Run): Promise<BrowserWorkforceRuntime | undefined>;
  /** Before a launch in `run`: a workforce still bound to an earlier run of the project is stopped first. */
  workforceRuntimeForLaunch(projectId: string, run: Run): Promise<BrowserWorkforceRuntime | undefined>;
  /**
   * Launch the app's workforce in its run — or report the one already launched there (idempotent). Without `start`,
   * nothing runs until someone gives it work; with `start` (Play), the run's runtime kicks an idle team off on its
   * objectives, after the grants are accepted when a review waits.
   */
  launch(projectId: string, run: Run, options?: { start?: boolean }): Promise<WorkforceLaunch<Run>>;
  /** Stop a project's workforce (cancel its work, decline what waits) and forget it. */
  stop(projectId: string, reason: string): Promise<boolean>;
}

/** A run with no services (an agents-only app) is stopped only when its run says so. */
export function workforceRunStopped(run: Pick<WorkforceRun, "stopped" | "services">): boolean {
  if (run.stopped?.()) return true;
  const services = run.services();
  return services.length > 0 && services.every((service) => service.state === "stopped");
}

/** A manifest watch (subscribed before a launch) the projection takes when the workforce appears. */
interface ManifestWatch {
  unwatch: () => void;
}

export function createProjectWorkforces<Run extends WorkforceRun>(deps: ProjectWorkforcesDeps<Run>): ProjectWorkforces<Run> {
  const launched = new Map<string, LaunchedWorkforce<Run>>();
  /** A project's launch in flight, and the run it is for. */
  const launching = new Map<string, { run: Run; done: Promise<WorkforceLaunch<Run>> }>();
  /** A project's workforce that is stopping: its final checkpoint save is still in flight. A relaunch waits for it, or it would recover an older checkpoint and then be overwritten by the predecessor's last save (charges lost). */
  const stopping = new Map<string, Promise<void>>();
  const pendingWatches = new Map<string, ManifestWatch>();
  /** The runtime each projected workforce belongs to (what `stop` stops). */
  const owners = new WeakMap<LaunchedWorkforce<Run>, BrowserWorkforceRuntime>();
  /** The runtime built here for a run whose target set none. */
  const built = new WeakMap<Run, Promise<BrowserWorkforceRuntime>>();
  /** The runtimes whose launches and stops this tab already projects. */
  const followed = new WeakSet<BrowserWorkforceRuntime>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  const runDeclaresAgents = (run: Run | null | undefined): boolean => run?.workforce !== undefined || typeof run?.workforceHost === "function";

  function runtimeOf(run: Run): Promise<BrowserWorkforceRuntime> | undefined {
    if (run.workforce) return Promise.resolve(run.workforce);
    if (typeof run.workforceHost !== "function") return undefined;
    let made = built.get(run);
    if (!made) {
      made = deps.createRuntime(run);
      built.set(run, made);
    }
    return made;
  }

  /** Remember a stop in flight, so a relaunch of the project waits for its final checkpoint save (and still sees a stop's failure). */
  function trackStop(projectId: string, stop: Promise<unknown>): Promise<unknown> {
    const finished: Promise<void> = stop.then(() => undefined, () => undefined).finally(() => {
      if (stopping.get(projectId) === finished) stopping.delete(projectId);
    });
    stopping.set(projectId, finished);
    return stop;
  }

  /** Project `runtime`'s launches and stops as the project's launched workforce; its run stopping stops it. */
  function follow(projectId: string, run: Run, runtime: BrowserWorkforceRuntime): void {
    if (followed.has(runtime)) return;
    followed.add(runtime);
    let offRun: (() => void) | undefined;
    const sync = () => {
      const held = runtime.current();
      const entry = launched.get(projectId);
      if (held) {
        if (entry && owners.get(entry) === runtime && entry.workforce === held.workforce) return;
        const next: LaunchedWorkforce<Run> = { projectId, session: run, org: held.org, workforce: held.workforce, ...(held.grants ? { grants: held.grants } : {}) };
        const watch = pendingWatches.get(projectId);
        if (watch) {
          pendingWatches.delete(projectId);
          next.unwatch = watch.unwatch;
        }
        launched.set(projectId, next);
        owners.set(next, runtime);
        // The workforce lives in its run: when the run stops (a new start, the editor taking the runtime), it stops too.
        offRun ??= run.onState(() => {
          if (!runtime.current() || !workforceRunStopped(run)) return;
          offRun?.();
          offRun = undefined;
          void trackStop(projectId, runtime.stop("The app stopped.")).catch(deps.onError("Stopping the workforce"));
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

  async function workforceRuntimeFor(projectId: string, run: Run): Promise<BrowserWorkforceRuntime | undefined> {
    const runtime = await runtimeOf(run);
    if (runtime) follow(projectId, run, runtime);
    return runtime;
  }

  async function stop(projectId: string, reason: string): Promise<boolean> {
    const held = launched.get(projectId);
    if (!held) return false;
    launched.delete(projectId);
    held.unwatch?.();
    notify();
    const runtime = owners.get(held);
    await trackStop(projectId, runtime ? runtime.stop(reason) : held.workforce.stop(reason));
    return true;
  }

  async function workforceRuntimeForLaunch(projectId: string, run: Run): Promise<BrowserWorkforceRuntime | undefined> {
    const held = launched.get(projectId);
    if (held && held.session !== run) await stop(projectId, "The app was started again.");
    return workforceRuntimeFor(projectId, run);
  }

  /** Follow the run's manifest budget: a follower bound to the runtime (subscribed now, attached when the workforce is up), and the function that stops listening. */
  function watchManifestOf(run: Run, runtime: BrowserWorkforceRuntime): ManifestWatch | undefined {
    if (typeof run.watchManifest !== "function") return undefined;
    const follower = bindManifestFollower(runtime, deps.onError("Applying the edited workforce budget"));
    const unwatchRun = run.watchManifest(follower, deps.onError("Reading the edited manifest"));
    return {
      unwatch: () => {
        unwatchRun();
        follower.dispose();
      },
    };
  }

  async function launchInRuntime(projectId: string, run: Run, options: { start?: boolean }): Promise<WorkforceLaunch<Run>> {
    const runtime = await workforceRuntimeForLaunch(projectId, run);
    if (!runtime) return { ok: false, code: "not-declared" };
    // A predecessor stopped elsewhere (its run ended) may still be saving: its last state lands before this launch reads the checkpoint.
    await stopping.get(projectId);
    // Subscribed BEFORE the workforce starts (a budget edited while it starts, or while it waits on its grants, is kept and
    // applied once it is up), and a slow read of an older save never overwrites a newer one (`manifestFollower.ts`).
    const fresh = launched.get(projectId)?.session !== run;
    const watch = fresh ? watchManifestOf(run, runtime) : undefined;
    if (watch) pendingWatches.set(projectId, watch);
    try {
      const started = await runtime.launch(options.start ? { start: true } : {});
      if (!started.ok) return { ok: false, code: started.code };
      const entry = launched.get(projectId);
      // Stopped (or replaced) while it launched: nothing of this launch is held.
      if (!entry || entry.workforce !== started.session.workforce) return { ok: false, code: "not-declared" };
      return { ok: true, launched: entry, already: started.already };
    } finally {
      // A watch the projection did not take (the launch failed, was declined or was already up) stops following.
      if (watch && pendingWatches.get(projectId) === watch) {
        pendingWatches.delete(projectId);
        watch.unwatch();
      }
    }
  }

  async function launch(projectId: string, run: Run, options: { start?: boolean } = {}): Promise<WorkforceLaunch<Run>> {
    const held = launched.get(projectId);
    if (held?.session === run && !options.start) return { ok: true, launched: held, already: true };
    // One launch at a time per project: a second caller for the same run shares it (a `start` caller runs after it, to kick the
    // team off). A caller for another run of the project is answered about that run, after this launch.
    const pending = launching.get(projectId);
    if (pending?.run === run && !options.start) return pending.done;
    const done: Promise<WorkforceLaunch<Run>> = (async () => {
      // The predecessor's failure is its own caller's to hear; this launch only waits for it to settle.
      if (pending) await pending.done.catch(() => undefined);
      return launchInRuntime(projectId, run, options);
    })().finally(() => {
      if (launching.get(projectId)?.done === done) launching.delete(projectId);
    });
    launching.set(projectId, { run, done });
    return done;
  }

  return {
    workforceFor: (projectId) => launched.get(projectId),
    launchedWorkforces: () => [...launched.values()],
    subscribeWorkforces(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    runDeclaresAgents,
    runStopped: workforceRunStopped,
    workforceRuntimeFor,
    workforceRuntimeForLaunch,
    launch,
    stop,
  };
}
