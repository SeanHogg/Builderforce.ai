/**
 * The `browser` RunTarget (PRD 31 §W9) — the blueprint's services run in this tab on
 * our WebContainers application runtime: Node services on the `node` provider, Python
 * (Pyodide) on `python`, PHP (php-wasm) on `php`, .NET on `dotnet`, prebuilt Rust
 * (wasm32-wasip1) modules on `rust`, the database as PGlite (persistent, host origin)
 * on the `pglite` provider, and Python training scripts as `training` services on
 * `python` (with `import torch`; their saved adapters are read back by
 * `lib/training/trainingServiceAdapter.ts`). Disposing the application drops its
 * per-application runtime state (`forgetApplication`, called by the application runtime).
 *
 * It runs on THE page's one preview runtime, holding its lease
 * (`bootSharedPreviewRuntime(owner)`) — never a second instance. So:
 * - at most one application at a time: a new start disposes the previous one first;
 * - starts are SERIALISED (one chain), and each checks after every await that no newer
 *   start has begun since (a generation token) — a superseded start gives up cleanly;
 * - when the workspace takes the runtime, the application is disposed and its session
 *   reads `stopped` (the lease's revocation).
 * It starts only on request (`startsOn: 'request'`): it spends the user's tab.
 * The application runtime itself is loaded on Run, so bundles pay nothing until then.
 */
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { watchManifest } from './manifestWatch';
import { projectRuntimeFiles } from '../browserRuntime/projectRuntimeFiles';
import {
  bootSharedPreviewRuntime, previewRelayHost, releaseSharedPreviewRuntime, replaceProjectFiles, sharedPreviewRuntimeId,
} from '@/lib/browserRuntime/previewRuntime';
import { watchSessionStages } from './serviceStages';
import { prepareApplicationPolicy } from '@/lib/browserRuntime/previewRuntimeOptions';
import { PREVIEW_PHP_OPTIONS } from '@/lib/browserRuntime/previewPhpOptions';
import { PREVIEW_PYTHON_PROVIDES } from '@/lib/browserRuntime/previewPythonOptions';
import { loadWebcontainers } from '@/lib/browserRuntime/webcontainersPackage';
import { recordedFailure } from '@/lib/reportError';
import { PREVIEW_CAPTURE_SCRIPT } from '@/lib/previewCapture/captureScript';
import { acceptBlueprintInBrowser } from './browserAcceptance';
import { acceptWorkspace, unreadableDetail } from './browserWorkspaceAcceptance';
import { reservePreviewBudget } from './previewResourceLease';
import { webHostRelay } from './webHostRelay';
import { browserRunSession, type BrowserRunHandle } from './browserRunSession';
import type { Acceptance, RunContext, RunStart, RunTarget } from './runTarget';

/** The lease id the run target holds the shared runtime under. */
export const RUN_TARGET_OWNER = 'run-target';

/** The application holding the shared runtime, if any. */
let current: BrowserRunHandle | null = null;
/** Bumped by every start; a start whose token is stale has been superseded. */
let generation = 0;
/** Starts run one after another; this is the tail. */
let chain: Promise<unknown> = Promise.resolve();

async function disposeCurrent(): Promise<void> {
  await current?.session.stop();
}

async function startSerialised(blueprint: AppBlueprint | null, context: RunContext, token: number): Promise<RunStart> {
  const superseded = (): RunStart => ({ ok: false, code: 'superseded' });
  const { files, unreadable } = await context.loadFiles();
  if (token !== generation) return superseded();
  if (unreadable.length > 0) return { ok: false, code: 'noFiles', detail: unreadableDetail(unreadable) };
  if (Object.keys(files).length === 0) return { ok: false, code: 'noFiles' };

  const [app, wc] = await Promise.all([
    import('@seanhogg/builderforce-webcontainers/app'),
    loadWebcontainers(),
  ]);
  if (token !== generation) return superseded();
  // What only the files tell (a native-only Python package, a PHP extension php-wasm
  // lacks) is judged now, on the loaded files — BEFORE the current run is disposed or the
  // shared runtime is booted and taken from the workspace — so a decline names it and
  // costs nothing, rather than a start that never gets going.
  const projectFiles = new wc.VirtualFileSystem();
  projectFiles.writeTree(projectRuntimeFiles(files));
  const judged = await acceptWorkspace(blueprint, context.projectId, files, projectFiles);
  if (token !== generation) return superseded();
  if (!judged.ok) return judged;

  const children = judged.tree?.children.length
    ? (await import('./childEnvironmentGroup')).childEnvironmentGroup(context.projectId, judged.tree.children, context.progress)
    : undefined;
  const reservation = judged.resourceBudget ? await reservePreviewBudget(context.projectId, judged.resourceBudget) : undefined;
  let scheduled: import('./browserJobs').BrowserSchedule | undefined;
  let running = false;
  /** Somebody else has the runtime now: it is not this start's to go on with. */
  let taken = false;
  let unadoptedRuntime: Awaited<ReturnType<typeof bootSharedPreviewRuntime>> | undefined;
  let unadoptedApp: ReturnType<typeof app.startApplicationRuntime> | undefined;
  try {
    if (token !== generation) return superseded();
    await disposeCurrent();
    // The capture script belongs to the run: it leaves the preview pages when the run does.
    let booted: { setPreviewScripts(scripts: string[]): void } | null = null;
    context.progress?.stage({ stage: 'preparing', what: 'runtime', host: previewRelayHost() });
    const runtime = await bootSharedPreviewRuntime({
      id: RUN_TARGET_OWNER,
      onRevoked: async () => {
        taken = true;
        const held = current;
        current = null;
        await held?.revoke();
        booted?.setPreviewScripts([]);
      },
    }, context.projectId);
    booted = runtime;
    unadoptedRuntime = runtime;
    if (token !== generation) return superseded();
    if (judged.spec.ingress?.routes.length && typeof runtime.registerIngress !== 'function') {
      return { ok: false, code: 'runtimeUnavailable', detail: 'ingress.routes (registerIngress)' };
    }
    replaceProjectFiles(runtime, judged.tree?.files ?? files, context.projectId);
    context.progress?.stage({ stage: 'preparing', what: 'mounted', count: Object.keys(judged.tree?.files ?? files).length });
    // Every page the app serves answers the agent's `preview_screenshot` from inside itself.
    runtime.setPreviewScripts([PREVIEW_CAPTURE_SCRIPT]);

    if (judged.schedule) {
      const { prepareBrowserSchedule } = await import('./browserJobs');
      scheduled = await prepareBrowserSchedule(context.projectId, judged.schedule.environment, judged.schedule, runtime);
    }
    const node = app.createNodeProvider(runtime);
    // A project without a manifest, or one that says nothing about state, is durable (opt-out).
    const statePolicy = judged.state ?? (await import('@seanhogg/builderforce-webcontainers-core/manifest')).resolveStatePolicy(null);
    const durable = statePolicy.durability === 'durable';
    const spec = durable && statePolicy.tempFiles === 'durable'
      ? (await import('./previewState')).prepareDurableScratch(judged.spec, runtime.root, runtime.fs)
      : judged.spec;
    const hostRelay = webHostRelay(app, judged.spec);
    const providers = [
      node,
      app.createPgliteProvider(runtime),
      app.createValkeyProvider(runtime),
      // Training services checkpoint and keep their artifacts through the runtime's training
      // channel (absent until the runtime boots with `python.training`: then they are declined,
      // by the provider, with the reason); `import torch` comes from the boot's torch extension.
      app.createPythonProvider(runtime, { fs: runtime.fs, provides: PREVIEW_PYTHON_PROVIDES, training: runtime.pythonTraining }),
      // The same PHP options the runtime booted with, and the PHP its processes report.
      app.createPhpProvider(runtime, { fs: runtime.fs, php: PREVIEW_PHP_OPTIONS, platform: runtime.phpPlatform }),
      app.createDotnetProvider(runtime, { fs: runtime.fs }),
      app.createRustProvider(runtime, { fs: runtime.fs }),
      // The web target of Expo / Capacitor apps; native commands are declined by the provider with a reason.
      app.createMobileWebProvider(runtime, 'expo'),
      app.createMobileWebProvider(runtime, 'capacitor'),
    ];
    const application = app.startApplicationRuntime(spec, {
      // The runtime the services spawn on: its port policy puts the app's `dependsOn`
      // graph in force while it runs, and its attributed processes end when it stops.
      runtime,
      // Models for the services that declare an `ai` resource: through the signed-in session, never an env key.
      hostRelay,
      // A scheduled job runs in its Node service once that service started (the job runner hears each start).
      providers: scheduled?.providers(providers) ?? providers,
    });
    unadoptedApp = application;
    // Releasing through application disposal also covers ownership revocation.
    const stateAbort = new AbortController();
    let saved: Awaited<ReturnType<typeof import('./previewState').openPreviewState>> | undefined;
    const managed = reservation || children || scheduled || durable ? { ...application, dispose: async () => {
      stateAbort.abort();
      try {
        try { await Promise.all([children?.dispose(), scheduled?.dispose()]); } finally { await application.dispose(); }
      } finally {
        try { await saved?.close(); } finally { await reservation?.release(); }
      }
    } } : application;
    const handle = browserRunSession(managed, () => {
      if (current !== handle) return;
      current = null;
      runtime.setPreviewScripts([]);
      releaseSharedPreviewRuntime(RUN_TARGET_OWNER);
    }, judged.previewServices, runtime, {
      spec: judged.spec,
      name: judged.name ?? null,
      environment: judged.environment?.name ?? null,
      tier: judged.environment?.tier ?? null,
    });
    if (judged.agents) {
      const { manifest, environment, durable: checkpoints } = judged.agents;
      // The same ports the app's services have: its model relay, its files, and the `env.*` port per agent
      // (allowlist, idempotency, the Shield's refusals) — the workforce adds no second channel to anything.
      const workforceHost = async () => {
        const { createEnvironmentToolPort, workforceHostServices } = await import('@seanhogg/builderforce-webcontainers/agents');
        const shield = runtime.security();
        const { platformMemoryServices } = await import('@/lib/workforce/platformMemory');
        return workforceHostServices({
          // Signed in to a platform project: each agent's memory is the platform's (`agent_memory`, scope `agent`), qualified by
          // that project (never the application id). Signed out or a local workspace: the host store's (the engine says so).
          ...platformMemoryServices(context.platformProjectId),
          manifest,
          environment,
          application,
          runtime,
          relay: hostRelay,
          shield,
          // The environment's state policy: `checkpoints: durable` keeps the workforce across reloads.
          durable: checkpoints,
          // AVR-16: the agents wait for a person to accept what they ask for (the world's review panel).
          awaitGrantAcceptance: true,
          environmentPort: (agent) => createEnvironmentToolPort({ fs: runtime.fs, runtime, app: application, shield }, { id: agent.id, tools: agent.tools }),
          report: (kind, subject, text) => {
            // A failed run (subject `agent:<id>`) is in the world's feed already; what is recorded here is the host's own trouble:
            // a store that cannot open, and a workforce that failed to start after the person accepted it.
            if (kind === 'diagnostics' || !subject.startsWith('agent:')) recordedFailure(`Workforce ${subject}`, undefined)(new Error(text));
          },
        });
      };
      handle.session.workforceHost = workforceHost;
      // ONE workforce runtime per run (launch, stop, the `runtime.workforce_*` tools, scheduled agent fires).
      const workforce = (await import('@/lib/workforce/tabWorkforces')).createTabRunWorkforce(workforceHost);
      handle.session.workforce = workforce;
      // An agent's cron trigger assigns it work while its workforce runs; with none launched, nothing is bound and the fire is
      // skipped — the same binding the VS Code launcher uses (`bindWorkforceSchedule`).
      if (scheduled) (await import('@builderforce/agent-workforce/browser')).bindWorkforceSchedule(workforce, scheduled);
    }
    if (judged.agents) {
      const environmentName = judged.agents.environment;
      handle.session.watchManifest = (listener, onError) =>
        watchManifest(
          runtime.fs,
          async (text) => {
            const { parseManifest, resolveEnvironment } = await import('@seanhogg/builderforce-webcontainers-core/manifest');
            const parsed = parseManifest(text).manifest;
            // Neither failure may fall back to a manifest that is not this environment's: the watcher reports it (its catch) and the
            // workforce keeps the budget it has.
            if (!parsed) throw new Error('The edited manifest could not be parsed.');
            const resolved = resolveEnvironment(parsed, environmentName).manifest;
            if (!resolved) throw new Error(`The edited manifest has no environment "${environmentName}" to read the budget from.`);
            return resolved;
          },
          listener,
          onError,
        );
    }
    handle.session.serviceRoot = (id) => {
      const service = judged.spec.services.find(item => item.id === id);
      return service ? (service.root ?? '/') : undefined;
    };
    if (taken) return superseded();
    current = handle;
    unadoptedRuntime = undefined;
    unadoptedApp = undefined;
    reservation?.bind(() => { void handle.session.stop().catch(recordedFailure('Stopping an expired preview', undefined)); });
    // Restore after mounting the authoritative workspace, before any guest process starts.
    if (durable) {
      try {
        const { openPreviewState } = await import('./previewState');
        saved = await openPreviewState(context.projectId, judged.tree?.files ?? files, runtime.fs, statePolicy, stateAbort.signal, { onChange: handle.notify });
        if (stateAbort.signal.aborted) { await saved.close(); return superseded(); }
        const opened = saved;
        handle.session.checkpoint = () => opened.checkpoint();
        handle.session.persistence = () => opened.persistence?.();
      } catch (error) { await handle.session.stop(); throw error; }
    } else {
      handle.session.persistence = () => ({ durability: 'ephemeral', status: 'off', storage: 'unknown' });
      void import('./previewState').then(({ discardPreviewState }) => discardPreviewState?.(context.projectId))
        .catch(recordedFailure('Discarding opted-out preview state', undefined));
    }
    // The application's signed egress policy, before its first process asks for it (W10 control 6).
    try {
      await prepareApplicationPolicy(context.projectId, application.applicationId, sharedPreviewRuntimeId(),
        (runtimeId, applicationId) => wc.previewOriginKey(runtimeId, applicationId));
    } catch (error) {
      await handle.session.stop();
      throw error;
    }
    if (children && token === generation && current === handle && reservation?.active()) {
      try { await children.start(); } catch (error) { await handle.session.stop(); throw error; }
    }
    // A newer start, a stop or a revocation while it minted: this application must not start.
    if (token !== generation || current !== handle || (reservation && !reservation.active())) {
      await handle.session.stop();
      return superseded();
    }
    // Each service's stage and output reach the terminal as they happen; the watch ends with the session (stop or revoke).
    if (context.progress) watchSessionStages(handle.session, application, context.progress, { commandOf: (id) => judged.spec.services.find((service) => service.id === id)?.command, urlOf: (id) => handle.session.url(id) });
    // Not awaited: the session is the surface's view of the start, service by service.
    // A service that fails for good is already on the session (its state and error);
    // anything else is a fault of ours, and recorded.
    void application.start().then(() => scheduled?.start()).catch((error: unknown) => {
      if (!(error instanceof app.ApplicationStartError)) recordedFailure('Starting the browser run', undefined)(error);
    });
    running = true;
    return { ok: true, session: children?.attach(handle.session) ?? handle.session };
  } finally {
    if (!running) {
      try {
        await scheduled?.dispose();
      } finally {
        try { await unadoptedApp?.dispose(); } finally {
          try {
            // One that was taken has been let go already: its scripts and its lease are somebody else's.
            if (unadoptedRuntime && !taken) {
              try { unadoptedRuntime.setPreviewScripts([]); } finally { releaseSharedPreviewRuntime(RUN_TARGET_OWNER); }
            }
          } finally { await reservation?.release(); }
        }
      }
    }
  }
}

/** Start in the browser, after any start already under way; a newer start supersedes this one. */
export function startInBrowser(blueprint: AppBlueprint | null, context: RunContext): Promise<RunStart> {
  const token = ++generation;
  const started = chain.then(() => startSerialised(blueprint, context, token));
  // The chain only orders starts; each start's own outcome (or rejection) goes to its caller.
  chain = started.then(() => undefined, () => undefined);
  return started;
}

export const browserRunTarget: RunTarget = {
  id: 'browser',
  startsOn: 'request',
  accepts(blueprint): Acceptance {
    const accepted = acceptBlueprintInBrowser(blueprint);
    return accepted.ok ? { ok: true } : accepted;
  },
  async acceptsWorkspace(blueprint, context) {
    const { files, unreadable } = await (context.loadManifestFiles ?? context.loadFiles)();
    const path = MANIFEST_READ_PATHS.find((entry) => Object.hasOwn(files, entry) || unreadable.includes(entry));
    if (!path) return acceptBlueprintInBrowser(blueprint);
    if (unreadable.includes(path)) return { ok: false, code: 'noFiles', detail: path };
    return acceptWorkspace(blueprint, context.projectId, files, undefined, context.loadFiles);
  },
  start: startInBrowser,
};
