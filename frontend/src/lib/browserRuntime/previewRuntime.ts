/**
 * The page's in-browser runtime (BuilderForce WebContainers), booted once and
 * shared: the instant preview, `npm install`, dev servers and the terminal all
 * run on this one instance.
 *
 * Relay mode: the preview is served from `preview.builderforce.ai`, never from
 * the app's own origin — and so are the processes (`node`, `npm`, the shell,
 * `python`/`pip`/`uvicorn`, `php`/`composer`), which the relay starts on that origin. Canvas projects run AI-written code and
 * arbitrary npm packages; on builderforce.ai they could read the user's session.
 * The API serves the relay page and workers there
 * (`api/src/presentation/middleware/browserPreviewOrigin.ts`). Applications get their own
 * origin, egress policy and shield telemetry from `previewRuntimeOptions.ts`. The runtime's
 * `id` is the project it is first booted for (`bootSharedPreviewRuntime(owner, projectId)`).
 *
 * The package is imported lazily, so the editor's bundle pays nothing until Run.
 *
 * No "Built with" badge here: this preview is the builder's own workspace, inside
 * Builderforce already. The badge belongs on the PUBLISHED site, where the platform
 * adds its own ("Made with Builderforce.ai", free tier) — `api/src/application/ide/siteAttribution.ts`.
 */
import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import { recordedFailure } from '@/lib/reportError';
import { previewPythonOptions } from './previewPythonOptions';
import { PREVIEW_PHP_OPTIONS } from './previewPhpOptions';
import { previewDotnetOptions } from './previewDotnetOptions';
import { projectRuntimeFiles } from './projectRuntimeFiles';
import { previewRuntimeIdOf, previewShieldOptions } from './previewRuntimeOptions';
import { attachPreviewSignals } from './previewSignals';
import { loadWebcontainers } from './webcontainersPackage';
import { measureFiles, setPreviewRunningProbe, timeWrite } from './writeTiming';
import { DEFAULT_RELAY_URL, assertSupportedRelayUrl, explainRelayFailure } from './relayDiagnosis';

/**
 * The relay page, at a PATH on the shared preview host — the only form that host serves (its bare
 * root and nested `<key>.preview.` hosts are not served; each application's own origin is the
 * sibling `<key>-preview.` host, `previewRuntimeOptions.ts`). An override in an unsupported form is
 * refused at boot with that reason instead of timing out as "did not start".
 */
const RELAY_URL = process.env.NEXT_PUBLIC_PREVIEW_RELAY_URL || DEFAULT_RELAY_URL;

/** The relay's host (`preview.builderforce.ai`) — what a run's terminal names while it connects. The URL itself when unparseable. */
export function previewRelayHost(): string {
  try {
    return new URL(RELAY_URL).host;
  } catch {
    // error-logging: an unparseable override is refused (and reported) at boot by `assertSupportedRelayUrl`; here it is only named.
    return RELAY_URL;
  }
}

let booting: Promise<PreviewRuntime> | null = null;

/**
 * Who is using the shared runtime right now. ONE owner at a time: the runtime holds
 * one project's files, so a second user would write over the first's. Taking it from
 * another owner REVOKES that owner first (awaited) — e.g. the panel's browser run
 * disposes its application before the workspace mounts its files, and the other way
 * round. The editor's own consumers (instant preview, dev server, shell, installs)
 * are ONE owner, {@link WORKSPACE_OWNER}, so they never revoke each other.
 */
export interface PreviewRuntimeOwner {
  id: string;
  /** Called once when another owner takes the runtime; the runtime is theirs once it settles. */
  onRevoked?: () => void | Promise<void>;
}

/** A process the runtime started (`runtime.run(…)`). */
export type RuntimeProcess = ReturnType<PreviewRuntime['run']> & { killTree?: () => void };

/** The editor's processes on the runtime (dev server, terminal, commands) — stopped when it loses the runtime. */
const workspaceProcesses = new Set<RuntimeProcess>();
const workspaceRevokeListeners = new Set<() => void>();

/** Track a process the workspace started, so a revocation stops it. Returns the process. */
export function trackWorkspaceProcess<P extends RuntimeProcess>(process: P): P {
  workspaceProcesses.add(process);
  void process.wait().then(() => workspaceProcesses.delete(process), () => workspaceProcesses.delete(process));
  return process;
}

/** Hear when the workspace loses the runtime (its instant preview stops writing, say). */
export function onWorkspaceRevoked(listener: () => void): () => void {
  workspaceRevokeListeners.add(listener);
  return () => { workspaceRevokeListeners.delete(listener); };
}

export const WORKSPACE_OWNER: PreviewRuntimeOwner = {
  id: 'workspace',
  onRevoked: () => {
    for (const process of workspaceProcesses) {
      if (process.killTree) process.killTree();
      else process.kill();
    }
    workspaceProcesses.clear();
    for (const listener of [...workspaceRevokeListeners]) listener();
  },
};

/** How long a revoked owner gets to let go before the claimant goes ahead anyway. */
export const REVOKE_TIMEOUT_MS = 5_000;
// Switching project identity must finish disposing the previous relay and workers before boot.
let claims: Promise<unknown> = Promise.resolve();

let owner: PreviewRuntimeOwner | null = null;

/** The current owner's id, or null. */
export function sharedPreviewRuntimeOwner(): string | null {
  return owner?.id ?? null;
}

/** Revoke `previous`, bounded: a revocation that hangs or throws must not hold the runtime forever. */
async function revoke(previous: PreviewRuntimeOwner): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), REVOKE_TIMEOUT_MS); });
  try {
    return await Promise.race([Promise.resolve().then(() => previous.onRevoked?.()).then(() => true), timeout]);
  } catch (error) {
    recordedFailure(`Revoking the browser runtime from ${previous.id}`, undefined)(error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Taking the runtime would end work somebody waits for, and nobody agreed to that. */
export class RuntimeInUse extends Error {
  constructor() {
    super('The browser runtime is in use by a running agent.');
    this.name = 'RuntimeInUse';
  }
}

let inUse: () => boolean = () => false;

/** Who knows when taking the runtime from its holder would end work says so here (a session's agents). One rule for the page. */
export function guardSharedRuntime(rule: () => boolean): void {
  inUse = rule;
}

/** Taking the runtime now would end work: an automatic start leaves it, and a person is asked first. */
export const sharedRuntimeInUse = (): boolean => inUse();

async function disposeRuntime(): Promise<void> {
  if (!booting) return;
  const old = await booting;
  old.dispose();
  booting = null;
  runtimeId = null;
}

/** A person agreed to end what the runtime is used for: its holder lets go, so the next claim finds it free. */
export function yieldSharedPreviewRuntime(): Promise<void> {
  const yielded = claims.then(async () => {
    const previous = owner;
    owner = null;
    if (previous && !(await revoke(previous))) await disposeRuntime();
  });
  claims = yielded.catch(recordedFailure('Yielding the preview runtime', undefined));
  return yielded;
}

/**
 * Acquire the page's runtime, unless its holder's work would end ({@link RuntimeInUse}). An explicit project change starts a fresh runtime,
 * including its worker, relay, origin bindings and VFS. Requests are ordered so
 * delayed boots cannot publish a runtime that a different project now holds.
 */
export function bootSharedPreviewRuntime(claimant: PreviewRuntimeOwner = WORKSPACE_OWNER, projectId?: string): Promise<PreviewRuntime> {
  const claim = claims.then(async () => {
    const nextProject = projectId ?? currentProjectId ?? 'workspace';
    const switchProject = booting !== null && nextProject !== currentProjectId;
    const previous = owner;
    let retired = true;
    if (previous && (switchProject || previous.id !== claimant.id)) {
      if (inUse()) throw new RuntimeInUse();
      owner = null;
      retired = await revoke(previous);
    }
    if (switchProject || !retired) await disposeRuntime();
    currentProjectId = nextProject;
    const runtime = await bootRuntime(nextProject);
    owner = claimant;
    return runtime;
  });
  claims = claim.catch(recordedFailure('Claiming the preview runtime', undefined));
  return claim;
}

/** Give the runtime back (a no-op unless `ownerId` holds it). Nothing is stopped: the owner did that. */
export function releaseSharedPreviewRuntime(ownerId: string): void {
  if (owner?.id === ownerId) owner = null;
}

/** The id the page's runtime was booted with (it keys every application's preview origin), or null before boot. */
let runtimeId: string | null = null;
/** The project the runtime was last claimed for (shield events no application owns are filed under it). */
let currentProjectId: string | null = null;

/** The booted runtime's id: the project it was booted for, else `workspace` ({@link previewRuntimeIdOf}). */
export function sharedPreviewRuntimeId(): string | null {
  return runtimeId;
}

export async function bootChildPreviewRuntime(projectId: string, path: string): Promise<PreviewRuntime> {
  // Same refusal as the shared boot: an unsupported relay form is named, not timed out on for 15 s.
  assertSupportedRelayUrl(RELAY_URL);
  const wc = await loadWebcontainers();
  const id = await previewRuntimeIdOf('child:' + JSON.stringify([projectId, path]));
  return wc.startPreviewRuntime({
    relayUrl: RELAY_URL, id, attribution: false,
    ...previewShieldOptions(RELAY_URL, () => projectId, template => wc.previewOriginTemplate(template)),
  }).catch(async (error: unknown) => { throw await explainRelayFailure(error, RELAY_URL); });
}

function bootRuntime(projectId?: string): Promise<PreviewRuntime> {
  booting ??= loadWebcontainers()
    .then(async (wc) => {
      assertSupportedRelayUrl(RELAY_URL);
      const id = await previewRuntimeIdOf(projectId);
      runtimeId = id;
      return wc.startPreviewRuntime({
        relayUrl: RELAY_URL, id, attribution: false, php: PREVIEW_PHP_OPTIONS,
        // The .NET bundle on the shared preview host (one URL for every application; the API sends it with CORS).
        python: previewPythonOptions(RELAY_URL),
        dotnet: previewDotnetOptions(RELAY_URL),
        // Read only when per-app origins are on (a test's module mock may not provide it).
        ...previewShieldOptions(RELAY_URL, () => currentProjectId, (template) => wc.previewOriginTemplate(template)),
      });
    })
    .then((runtime) => {
      // The preview's errors and console reach the workspace through the runtime's own
      // channel, attached once for the page (`previewSignals.ts`).
      attachPreviewSignals(runtime);
      setPreviewRunningProbe(() => runtime.listProcesses().length > 0);
      return runtime;
    })
    .catch(async (error: unknown) => {
      booting = null; // a later Run may retry (the relay was unreachable, say)
      runtimeId = null;
      // A relay that "did not start" is said with the page it loaded and the step that failed (`relayDiagnosis.ts`).
      throw await explainRelayFailure(error, RELAY_URL);
    });
  return booting;
}

/**
 * The shared runtime only if something already booted it — never boots it. A reader of
 * the workspace's files (the knowledge review) offers them only when they exist, rather
 * than spinning up the relay to find an empty file system.
 */
export function peekSharedPreviewRuntime(): Promise<PreviewRuntime> | null {
  return booting;
}

/** Any `node_modules` folder — the root's, or a nested service root's (`/api/node_modules/…`). */
const INSTALLED = /(^|\/)node_modules\//;
const mountedProjects = new WeakMap<PreviewRuntime, string>();
const projectReplaceListeners = new Set<(runtime: PreviewRuntime) => void>();

export function onProjectFilesReplacing(listener: (runtime: PreviewRuntime) => void): () => void {
  projectReplaceListeners.add(listener);
  return () => { projectReplaceListeners.delete(listener); };
}

/**
 * Make the runtime hold exactly `files` — this project, now — while keeping what
 * `npm install` put in every `node_modules`, for the same project, so an unchanged `package.json` does not
 * reinstall (in the root or in a nested service root). One runtime serves the page,
 * so the previous run's files (another project, or files deleted since) go first.
 */
export function replaceProjectFiles(runtime: PreviewRuntime, files: Record<string, string>, projectId: string): void {
  const keepDependencies = mountedProjects.get(runtime) === projectId;
  mountedProjects.delete(runtime);
  for (const listener of projectReplaceListeners) listener(runtime);
  const stale = runtime.fs.list().filter((path) => !keepDependencies || !INSTALLED.test(path));
  timeWrite('rm', { fileCount: stale.length, totalBytes: 0 }, () => {
    for (const path of stale) runtime.fs.rm(path);
  });
  const mounted = projectRuntimeFiles(files);
  timeWrite('writeTree', () => measureFiles(mounted), () => runtime.writeTree(mounted));
  mountedProjects.set(runtime, projectId);
}
