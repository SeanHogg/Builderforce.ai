/**
 * A real shell for the web Brain: run ONE command line (`npm install`, `npm test`,
 * `npx tsc --noEmit`, `npm run build`) against a workspace's files, in OUR in-browser
 * runtime — the shared instance the preview runs on (`previewRuntime.ts`).
 *
 * The VS Code extension and the cloud Container back `run_command` with a real OS
 * shell; the web Brain could only read and write files, so "does it build?" had no
 * answer short of asking the person to press Run. This is the same capability
 * (`ShellCapability` from `@builderforce/agent-tools`) over the browser runtime, so the
 * shared `run_command` definition runs here unchanged.
 *
 * ── ONE RUN ──────────────────────────────────────────────────────────────────────
 * 1. Mount the store's files (keeping `node_modules`, so an unchanged manifest does
 *    not reinstall) and snapshot exactly what was mounted.
 * 2. `bfsh -c "<line>"` — the runtime's shell runs one line non-interactively
 *    (`builderforce-webcontainers` packages/core/src/shell/program.ts:204, the same
 *    form its `child_process` `shell: true` uses, packages/core/src/node/childProcess.ts:71),
 *    so pipes, `&&` and quoting behave as they would in a terminal.
 * 3. Save back what the command changed — written, created or deleted source files,
 *    never dependencies or build output — so a codemod, a formatter or
 *    `npm install <pkg>` updating `package.json` reaches the workspace like an edit.
 *
 * Every command shares the workspace run's install snapshots (`installSnapshots.ts`):
 * after a reload it starts from the packages this browser kept rather than from nothing,
 * and a successful install is kept for the next visit.
 *
 * ── DECLINES ARE ANSWERS ─────────────────────────────────────────────────────────
 * A runtime that cannot boot (no service worker, the relay unreachable) is reported as
 * `{ ok: false, error }` the model can read and relay; nothing here throws.
 */
import type { PreviewRuntime, SnapshotStore } from '@seanhogg/builderforce-webcontainers';
import { posixCommandIn, type ShellCapability, type ShellJobStatus, type ShellRunOptions } from '@builderforce/agent-tools';
import { BACKGROUND_JOB_LIMIT_ERROR, backgroundWaitAbort, BROWSER_COMMAND_OUTPUT_CHARS as MAX_COMMAND_OUTPUT_CHARS, createBackgroundJobRegistry, DEFAULT_COMMAND_TIMEOUT_MS, waitForBackgroundJob } from '@builderforce/tool-output-policy';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import { readStoreFiles } from '@/lib/workspace/readStoreFiles';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { toolErrorMessage } from '@/lib/toolErrorMessage';
import { bootSharedPreviewRuntime, onProjectFilesReplacing, onWorkspaceRevoked, replaceProjectFiles, trackWorkspaceProcess, type RuntimeProcess } from './previewRuntime';
import { hasInstalledPackages, installSnapshotKey, restoreInstalledPackages, saveInstalledPackages } from './installSnapshots';
import { collectTail, MAX_SAVED_FILE_CHARS, saveBack, type WorkspaceShellResult } from './workspaceShellOutput';

export { DEFAULT_COMMAND_TIMEOUT_MS, MAX_COMMAND_OUTPUT_CHARS };

export { MAX_SAVED_FILE_CHARS, type WorkspaceShellResult };

/** How long a killed process gets to exit before it is forced, and the output stream to close. */
const SETTLE_MS = 2_000;

export interface WorkspaceShellDeps {
  /** The runtime to run in. Default: the page's shared preview runtime. */
  boot?: () => Promise<PreviewRuntime>;
  timeoutMs?: number;
  /**
   * Called with the live runtime just before each command runs — after the workspace is mounted, or found already mounted by
   * another command or a dev server. Writes the files THIS caller's command needs (a tool's own script) straight into the
   * runtime. They are never part of the store; keep them at a generated path (`isGeneratedPath`) so they are not saved back.
   */
  prepare?: (runtime: PreviewRuntime) => void;
  /** Told which paths a run saved back, so an open editor re-reads them. */
  onFilesChanged?: (workspaceId: WorkspaceId, paths: string[]) => void;
  onBackgroundComplete?: (command: string, result: WorkspaceShellResult) => void;
  /** Where install snapshots live. Default: the page's IndexedDB store; null turns them off. */
  snapshots?: SnapshotStore | null;
}

/** The shell's exit status for a command it could not find (`bfsh: command not found`). */
const COMMAND_NOT_FOUND = 127;

/** `npm install`, `pnpm add zod`, `yarn ci`… — a line that STARTS with a package install. */
const INSTALL_COMMAND = /^\s*(?:npm|pnpm|yarn)\s+(?:install|i|ci|add)(?:\s|$)/;

export function isInstallCommand(command: string): boolean {
  return INSTALL_COMMAND.test(command);
}

/** The runtime's manifest pair as the store now holds it: a lockfile `saveBack` refused is not there. */
function manifestFiles(runtime: PreviewRuntime, unsaved: ReadonlyArray<{ path: string }> = []): Record<string, string | undefined> {
  const text = (path: string) => {
    if (unsaved.some((file) => file.path === path)) return undefined;
    const content = runtime.fs.readFile(`/${path}`);
    return typeof content === 'string' ? content : undefined;
  };
  return { 'package.json': text('package.json'), 'package-lock.json': text('package-lock.json') };
}

/**
 * Serialize mount and save operations. Commands can overlap while they share one
 * active workspace. A caller from another workspace cannot replace that live tree.
 */
function serialQueue() {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };
}

const serialized = serialQueue();
const runForeground = serialQueue();
interface WorkspaceMount {
  key: string;
  files: Record<string, string>;
  unreadable: string[];
  running: number;
  generation: number;
  controller: AbortController;
}

const mounts = new WeakMap<PreviewRuntime, WorkspaceMount>();
let generation = 0;
onWorkspaceRevoked(() => { generation += 1; });
onProjectFilesReplacing((runtime) => {
  mounts.get(runtime)?.controller.abort();
  mounts.delete(runtime);
});

/** `value`, or undefined once `ms` passes first. */
async function settle<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Run one command line to completion (or the timeout) and report it. */
async function runInRuntime(
  runtime: PreviewRuntime,
  command: string,
  timeoutMs: number | undefined,
  signal: AbortSignal | undefined,
  onStart?: (output: ReturnType<typeof collectTail>, killTree?: () => void) => void,
): Promise<{ exitCode: number | undefined; timedOut: boolean; aborted: boolean; stdout: string }> {
  // Tracked: when a browser run takes the runtime, the workspace's commands stop with it.
  const child: RuntimeProcess = trackWorkspaceProcess(runtime.run('bfsh', ['-c', command]));
  const output = collectTail(child.combinedOutput);
  const killTree = child.killTree?.bind(child);
  onStart?.(output, killTree);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  const stop = new Promise<'timeout' | 'abort'>((resolve) => {
    if (timeoutMs !== undefined) timer = setTimeout(() => resolve('timeout'), timeoutMs);
    abort = () => resolve('abort');
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
  const outcome = await Promise.race([child.wait(), stop]).finally(() => {
    clearTimeout(timer);
    if (abort) signal?.removeEventListener('abort', abort);
  });

  let exitCode: number | undefined;
  const timedOut = outcome === 'timeout';
  const aborted = outcome === 'abort';
  if (timedOut || aborted) {
    if (killTree) killTree();
    else child.kill();
    exitCode = await settle(child.wait(), SETTLE_MS);
    if (exitCode === undefined) {
      child.kill('SIGKILL');
      exitCode = await settle(child.wait(), SETTLE_MS);
    }
  } else {
    exitCode = outcome;
  }
  await settle(output.done, SETTLE_MS);
  const { text, truncated } = output.text();
  return { exitCode, timedOut, aborted, stdout: truncated ? `[… earlier output truncated; showing the last ${MAX_COMMAND_OUTPUT_CHARS} characters]\n${text}` : text };
}

interface BrowserJob {
  controller: AbortController;
  status: ShellJobStatus['status'];
  output?: ReturnType<typeof collectTail>;
  killTree?: () => void;
  result?: WorkspaceShellResult;
  done: Promise<void>;
}

/**
 * The browser runtime as a {@link ShellCapability} over one workspace's files.
 */
export function createWorkspaceShell(store: WorkspaceFileStore, deps: WorkspaceShellDeps = {}): ShellCapability {
  const boot = deps.boot ?? bootSharedPreviewRuntime;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS;
  const workspaceKey = JSON.stringify([store.kind, store.id]);

  const run = async (command: string, opts: ShellRunOptions, job?: BrowserJob): Promise<WorkspaceShellResult> => {
    const signal = opts.signal;
    if (signal?.aborted) return { ok: false, aborted: true, error: 'The command was stopped' };
    // `bfsh -c` takes only a command line, so the working directory the shared tools hand over
    // (`ShellRunOptions.cwd`) is written in by the ONE shared helper; an unsafe one is refused.
    const scoped = posixCommandIn(opts.cwd, command);
    if (scoped === null) return { ok: false, error: `'${opts.cwd}' is not a directory inside the workspace, so no command was run there` };
    let runtime: PreviewRuntime;
    try {
      runtime = await boot();
    } catch (error) {
      return { ok: false, error: `The in-browser runtime is unavailable: ${toolErrorMessage(error, 'it could not start in this browser')}` };
    }

    let mount: WorkspaceMount | undefined;
    try {
      mount = await serialized(async () => {
        const current = mounts.get(runtime);
        if (current?.running && current.generation === generation) {
          if (current.key !== workspaceKey) return undefined;
          current.running += 1;
          return current;
        }
        const revision = generation;
        const { files, unreadable } = await readStoreFiles(store);
        if (revision !== generation) return undefined;
        replaceProjectFiles(runtime, files, String(store.id));
        const entry = { key: workspaceKey, files, unreadable, running: 1, generation: revision, controller: new AbortController() };
        mounts.set(runtime, entry);
        const isCurrent = () => mounts.get(runtime) === entry && generation === revision;
        const key = !hasInstalledPackages(runtime) ? installSnapshotKey(store.id, files) : null;
        if (key) await restoreInstalledPackages(runtime, key, deps.snapshots, isCurrent);
        return isCurrent() ? entry : undefined;
      });
    } catch (error) {
      return { ok: false, error: `The workspace files could not be loaded into the runtime: ${toolErrorMessage(error, 'the read failed')}` };
    }
    if (!mount) return { ok: false, code: 'refused', error: 'Another workspace is using the browser shell.' };
    const mounted = mount;
    const isCurrent = () => mounts.get(runtime) === mounted && mounted.generation === generation;
    const runSignal = signal ? AbortSignal.any([signal, mounted.controller.signal]) : mounted.controller.signal;
    const install = isInstallCommand(command);

    let ran: Awaited<ReturnType<typeof runInRuntime>>;
    let saved: Awaited<ReturnType<typeof saveBack>>;
    try {
      if (runSignal.aborted || !isCurrent()) return { ok: false, aborted: true, error: 'The command was stopped' };
      // Whatever the mount state (fresh, or reused while another command or a dev server holds it), the caller's own files are in place.
      deps.prepare?.(runtime);
      ran = await runInRuntime(runtime, scoped, job ? undefined : timeoutMs, runSignal, (output, killTree) => {
        if (!job) return;
        job.output = output;
        job.killTree = killTree;
      });
      // Capture and save even after a command fails or stops. A revoked runtime now
      // belongs to a different surface, so its files cannot be saved to this workspace.
      saved = await serialized(async () =>
        isCurrent() ? saveBack(runtime, store, mounted.files) : {},
      );
    } catch (error) {
      return { ok: false, error: toolErrorMessage(error, 'The command could not be completed') };
    } finally {
      mounted.running -= 1;
    }

    const touched = [...(saved.changedFiles ?? []), ...(saved.removedFiles ?? [])];
    if (touched.length) deps.onFilesChanged?.(store.id, touched);

    const ok = !ran.timedOut && !ran.aborted && ran.exitCode === 0;
    if (install && ok && isCurrent()) {
      // Keyed by the manifest the command LEFT (an `add` changed it), which is what the
      // store now holds and the next run will look up. Never awaited.
      const key = installSnapshotKey(store.id, manifestFiles(runtime, saved.unsavedFiles));
      if (key) void saveInstalledPackages(runtime, key, deps.snapshots, isCurrent);
    }
    const error = ran.aborted ? 'The command was stopped' : ran.timedOut
      ? `Timed out after ${Math.round(timeoutMs / 1000)}s and was stopped. A long-running process (a dev server, a watcher) never finishes here — the live preview already runs the app.`
      : ok ? undefined : `Exited with code ${ran.exitCode}.${ran.exitCode === COMMAND_NOT_FOUND && !install && !hasInstalledPackages(runtime) ? ' No dependencies are installed — run npm install first, then retry.' : ''}`;
    return {
      ok,
      stdout: ran.stdout,
      ...(ran.exitCode !== undefined ? { exitCode: ran.exitCode } : {}),
      ...(error ? { error } : {}),
      ...(ran.timedOut ? { timedOut: true, code: 'timeout' } : {}),
      ...(ran.aborted ? { aborted: true } : {}),
      ...(mounted.unreadable.length ? { unloadedFiles: mounted.unreadable } : {}),
      ...saved,
    };
  };

  const jobs = createBackgroundJobRegistry<BrowserJob>();
  function statusOf(id: string, job: BrowserJob | undefined): ShellJobStatus {
    if (!job) return { ok: false, id, status: 'unknown', error: 'No background command has that id' };
    const output = job.output?.text();
    return {
      id, status: job.status, ok: job.status === 'running' || job.result?.ok === true,
      ...(output ? { output: output.text, truncated: output.truncated } : {}),
      ...(job.result?.exitCode === undefined ? {} : { exitCode: job.result.exitCode }),
      ...(job.result?.error ? { error: job.result.error } : {}),
    };
  }

  return {
    run: (command, opts = {}) => runForeground(() => run(command, opts)),
    async start(command, opts = {}) {
      if (opts.signal?.aborted) return { ok: false, error: 'The command was stopped' };
      const id = jobs.reserve();
      if (!id) return { ok: false, error: BACKGROUND_JOB_LIMIT_ERROR };
      const controller = new AbortController();
      const signal = opts.signal ? AbortSignal.any([opts.signal, controller.signal]) : controller.signal;
      const job: BrowserJob = { controller, status: 'running', done: Promise.resolve() };
      job.done = run(command, { ...opts, signal }, job)
        .catch((error: unknown): WorkspaceShellResult => ({ ok: false, error: toolErrorMessage(error, 'The command failed') }))
        .then((result) => {
          job.result = result;
          job.status = result.aborted ? 'killed' : 'exited';
          if (!result.aborted) deps.onBackgroundComplete?.(command, result);
        });
      jobs.set(id, job);
      return { ok: true, id };
    },
    async poll(id, opts) {
      const job = jobs.get(id);
      const wait = Math.min(opts?.waitMs ?? 0, timeoutMs);
      if (job?.status === 'running' && wait > 0 && !opts?.signal?.aborted) {
        await waitForBackgroundJob(job.done, wait, backgroundWaitAbort(opts?.signal));
      }
      return statusOf(id, job);
    },
    async kill(id) {
      const job = jobs.get(id);
      if (job?.status === 'running') {
        job.status = 'killed';
        job.controller.abort();
        await waitForBackgroundJob(job.done, SETTLE_MS * 2);
      } else {
        job?.killTree?.();
      }
      return statusOf(id, job);
    },
  };
}
