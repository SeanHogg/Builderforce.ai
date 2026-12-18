/**
 * THE run sandbox port — the process a cloud run's shell and working tree live in.
 *
 * Every cloud run, on every plan, runs ONE engine: `cloudAgentEngine.ts`, ticked by
 * CloudRunnerDO. A Worker has no process and no disk, so what needs them — `run_command`,
 * the `git_*` tools, a build, a test, a dev server — is executed by a sandbox the engine
 * CALLS. The sandbox decides nothing: it owns no loop, no model choice, no commit and no
 * finalize. That is what the plan used to buy as a separate "container runtime" with its
 * own loop; the plan now decides only what the run is charged.
 *
 * The Cloudflare Container (`api/container/server.mjs`, behind AgentContainerDO) is the
 * one implementation. It is addressed per execution (`exec:<id>`) and answers a request
 * for a clone it does not hold with 409 `not_open` — a recycled instance — so the client
 * re-opens and retries once: the ticket branch already carries every committed write, so
 * a fresh clone IS the run's working tree.
 */
import type { ShellGit, ShellJobStart, ShellJobStatus, ShellResult } from '@builderforce/agent-tools';
import type { SandboxOpenSpec } from './sandboxOpenSpec';
import { isSandboxCapacityFailure } from './sandboxCapacity';
import { parseJsonOr } from '../../../domain/shared/json';
import { reportedFallback } from '../../observability/caughtErrorReporter';
import { readJsonResponse } from '../../shared/readJsonResponse';
import { errorMessageOf } from '../../../domain/shared/errors';

/** A list / read / write / delete in the sandbox's clone. */
export type SandboxFsRequest =
  | { op: 'list'; path?: string; glob?: string }
  | { op: 'read'; path: string }
  // `committed`: the engine already committed this change to the ticket branch, so the
  // sandbox absorbs it as history (fast-forward) rather than as a working-tree edit.
  | { op: 'write'; path: string; content: string; committed?: boolean }
  | { op: 'delete'; path: string; committed?: boolean };

export interface SandboxFsResult {
  ok: boolean;
  error?: string;
  content?: string;
  paths?: string[];
  truncated?: boolean;
  note?: string;
}

/** A post-edit check verdict: the D1 cascade's code-unit verifier; `steer` is the
 *  failures the model reads under D7. */
interface SandboxCheckVerdict {
  passed: boolean;
  verifier: string;
  reason?: string;
  steer?: string;
}

/**
 * The sandbox's BACKGROUND jobs. The job table lives in the sandbox itself (never in a
 * Worker isolate): a cloud run spans ticks, so a job started on one must be pollable on
 * the next, and the sandbox's close kills every job the run left.
 */
interface SandboxJobs {
  /** Start `command` in `cwd` (repo-relative; absent = the clone's root). */
  start(command: string, cwd?: string): Promise<ShellJobStart>;
  /** The job's state, after waiting up to `waitMs` for it to end. `signal` aborting ends
   *  the WAIT early with the status so far; the job runs on. */
  poll(id: string, opts?: { waitMs?: number; signal?: AbortSignal }): Promise<ShellJobStatus>;
  /** Kill the job and everything it started. */
  kill(id: string): Promise<ShellJobStatus>;
}

export interface RunSandbox {
  fs(req: SandboxFsRequest): Promise<SandboxFsResult>;
  /** A shell command in the clone's root. A directory is written into the command by the
   *  provider (`posixCommandIn`), never passed here. `signal` aborting kills it; `timeoutMs`
   *  (bounded by the sandbox's own ceiling) stops it sooner. */
  run(command: string, signal?: AbortSignal, timeoutMs?: number): Promise<ShellResult>;
  /** Background jobs; absent ⇒ the sandbox runs everything in the foreground. */
  jobs?: SandboxJobs;
  /** The remote half of `git_sync_latest` / `git_undo` / `git_redo`: the clone has no credential or network, so the
   *  sandbox server fetches and pushes through its private mirror. Absent ⇒ the git tools talk to `origin` themselves. */
  git?: ShellGit;
  /** The project's fast checks over the edits since the last drain — null when nothing
   *  was judged (or the run's levers do not run them). */
  checks(): Promise<SandboxCheckVerdict | null>;
  /** Dispose the clone at run end. Never throws. */
  close(): Promise<void>;
}

/** What `/sandbox/run` answers, on either transport. */
export interface SandboxRunReply { ok: boolean; exitCode?: number; output?: string; timedOut?: boolean; error?: string }

/** A `/sandbox/run` reply as the shared tools read it — ONE mapping for both transports. */
export function toShellResult(r: SandboxRunReply | { ok: false; error: string }): ShellResult {
  if ('exitCode' in r && typeof r.exitCode === 'number') {
    return { ok: r.ok, exitCode: r.exitCode, stdout: r.output ?? '', ...(r.timedOut ? { code: 'timeout', error: 'the command timed out and was stopped' } : {}) };
  }
  return { ok: false, error: r.error ?? 'the command did not run' };
}

/** The `/sandbox/job/*` paths, on either transport. */
export type SandboxJobPath = '/sandbox/job/start' | '/sandbox/job/poll' | '/sandbox/job/kill';

/** One request to the sandbox — a transport's own way of asking (HTTP call, mailbox post). */
type SandboxRequest = <T>(path: SandboxJobPath, body: Record<string, unknown>, signal?: AbortSignal) => Promise<T | { ok: false; error: string }>;

/** How long one poll request holds the sandbox: a longer wait is several slices, so an
 *  interrupted wait frees the sandbox (a pull-driven runner serves one request at a time)
 *  within a slice, and no single request is held for the foreground ceiling. */
export const SANDBOX_POLL_SLICE_MS = 20_000;

/** A `/sandbox/job/start` reply as the shared tools read it — ONE mapping for both transports. */
export function toJobStart(r: { ok: boolean; id?: string; error?: string }): ShellJobStart {
  return r.ok && typeof r.id === 'string' ? { ok: true, id: r.id } : { ok: false, error: r.error ?? 'the background job did not start' };
}

/** A `/sandbox/job/poll` or `/kill` reply as the shared tools read it. A reply with no job
 *  status (the sandbox was unreachable or recycled) is `unknown`, never a guess. */
export function toJobStatus(id: string, r: Partial<ShellJobStatus>): ShellJobStatus {
  if (typeof r.status === 'string') return { ...r, ok: r.ok === true, id: r.id ?? id, status: r.status };
  return { ok: false, id, status: 'unknown', error: r.error === 'not_open' ? `no background job "${id}" in this run (the sandbox was recycled)` : (r.error ?? 'the sandbox did not answer') };
}

/**
 * {@link SandboxJobs} over any transport — ONE mapping and ONE wait loop for both. A wait
 * is asked in slices of {@link SANDBOX_POLL_SLICE_MS}; an aborted wait answers with the
 * job's current state (a zero-wait poll), exactly as the editor's shell does.
 */
export function sandboxJobsOver(request: SandboxRequest): SandboxJobs {
  const ask = async (path: SandboxJobPath, id: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<ShellJobStatus> =>
    toJobStatus(id, await request<Partial<ShellJobStatus>>(path, { id, ...body }, signal));
  return {
    start: async (command, cwd) => toJobStart(await request<{ ok: boolean; id?: string; error?: string }>('/sandbox/job/start', { command, ...(cwd ? { cwd } : {}) })),
    poll: async (id, opts = {}) => {
      let remaining = Math.max(0, opts.waitMs ?? 0);
      for (;;) {
        const slice = Math.min(remaining, SANDBOX_POLL_SLICE_MS);
        const st = await ask('/sandbox/job/poll', id, { waitMs: slice }, opts.signal);
        // The aborted request answers nothing usable: read the job as it stands instead.
        if (opts.signal?.aborted) return st.status === 'unknown' ? ask('/sandbox/job/poll', id, { waitMs: 0 }) : st;
        remaining -= slice;
        if (st.status !== 'running' || remaining <= 0) return st;
      }
    },
    kill: (id) => ask('/sandbox/job/kill', id, {}),
  };
}

/** One `/sandbox/git` request to the sandbox — a transport's own way of asking. */
type SandboxGitRequest = (body: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; base?: string; output?: string }>;

/** {@link ShellGit} over any transport — ONE mapping for both. */
export function sandboxGitOver(request: SandboxGitRequest): ShellGit {
  return {
    sync: async (opts) => {
      const r = await request({ op: 'sync', ...(opts?.baseBranch ? { base: opts.baseBranch } : {}) });
      return { ok: r.ok === true, ...(r.error ? { error: r.error } : {}), ...(r.base ? { baseBranch: r.base } : {}) };
    },
    publish: async (opts) => {
      const r = await request({ op: 'publish', force: opts.force });
      return { ok: r.ok === true, ...(r.error ? { error: r.error } : {}), ...(r.output ? { output: r.output } : {}) };
    },
  };
}

/** A `/sandbox/checks` reply's verdict, or null when nothing was judged — ONE parse for both transports. */
export function toCheckVerdict(r: unknown): SandboxCheckVerdict | null {
  const v = r && typeof r === 'object' ? (r as { verdict?: SandboxCheckVerdict | null }).verdict : null;
  return v && typeof v.passed === 'boolean' ? v : null;
}

/** Just enough of a Durable Object stub to call the sandbox — testable without a binding. */
export interface SandboxTarget {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

const ORIGIN = 'https://agent-container';

/**
 * The container-backed sandbox. `openSpec` is resolved only when the sandbox has to be
 * (re)opened, so a run whose sandbox stays warm never mints a token or reads the repo
 * context again.
 */
export function createContainerSandbox(args: {
  target: SandboxTarget;
  executionId: number;
  openSpec: () => Promise<SandboxOpenSpec | null>;
}): RunSandbox {
  const { target, executionId } = args;
  const post = (path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> =>
    target.fetch(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ executionId, ...body }),
      ...(signal ? { signal } : {}),
    });

  const open = async (): Promise<{ ok: boolean; error?: string }> => {
    const spec = await args.openSpec();
    if (!spec) return { ok: false, error: 'this run has no repository the sandbox can clone' };
    const res = await post('/sandbox/open', { ...spec });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return res.ok && body.ok ? { ok: true } : { ok: false, error: body.error ?? `sandbox open answered ${res.status}` };
  };

  /** One call, re-opening once when the instance no longer holds this run's clone
   *  (`reopen: false` for a call a fresh clone could not answer anyway). */
  const call = async <T>(path: string, body: Record<string, unknown>, signal?: AbortSignal, reopen = true): Promise<T | { ok: false; error: string }> => {
    let res = await post(path, body, signal);
    if (res.status === 409 && reopen) {
      const opened = await open();
      if (!opened.ok) return { ok: false, error: `the run sandbox could not be reopened: ${opened.error}` };
      res = await post(path, body, signal);
    }
    const out = await readJsonResponse<T>(res);
    return out ?? { ok: false, error: `the run sandbox answered ${res.status}` };
  };

  const failed = (e: unknown): { ok: false; error: string } => ({ ok: false, error: `the run sandbox is unreachable: ${errorMessageOf(e)}` });

  return {
    fs: (req) => call<SandboxFsResult>('/sandbox/fs', { ...req }).catch(failed),
    run: async (command, signal, timeoutMs) =>
      toShellResult(await call<SandboxRunReply>('/sandbox/run', { command, ...(timeoutMs ? { timeoutMs } : {}) }, signal).catch(failed)),
    // A recycled instance has lost its jobs, so only a START re-opens it; a poll or kill
    // there answers `unknown` rather than cloning a repo to look for a job that is gone.
    jobs: sandboxJobsOver(<T>(path: SandboxJobPath, body: Record<string, unknown>, signal?: AbortSignal) => call<T>(path, body, signal, path === '/sandbox/job/start').catch(failed)),
    // A sync may re-open a recycled instance (a fresh clone of the branch is a correct place to sync into); a PUBLISH
    // may not: a fresh clone holds none of the run's local commits, so "nothing to publish" would hide lost work.
    git: {
      sync: (opts) => sandboxGitOver((body) => call<{ ok: boolean; error?: string; base?: string }>('/sandbox/git', body).catch(failed)).sync(opts),
      publish: (opts) => sandboxGitOver((body) => call<{ ok: boolean; error?: string; output?: string }>('/sandbox/git', body, undefined, false).catch(failed)).publish(opts),
    },
    // A recycled instance has drained nothing: a fresh clone has no edits to judge.
    checks: async () => toCheckVerdict(await call<unknown>('/sandbox/checks', {}, undefined, false).catch(failed)),
    close: async () => {
      await post('/sandbox/close', {}).catch(reportedFallback(undefined, { source: 'application/runtime/sandbox/runSandbox.ts', operation: 'closeSandbox' }));
    },
  };
}

/** Open the sandbox now (the run's first tick), so the clone and the preview are warming
 *  while the first model turn is in flight. Verdict, never throws. */
export async function openRunSandbox(target: SandboxTarget, spec: SandboxOpenSpec): Promise<{ ok: boolean; error?: string; code?: string; capacity?: true }> {
  try {
    const res = await target.fetch(`${ORIGIN}/sandbox/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(spec),
    });
    const text = await res.text().catch(() => '');
    // A platform error can have a plain-text body — `parseJsonOr` is the one owner of that fallback.
    const body = parseJsonOr<{ ok?: boolean; error?: string; code?: string } | null>(text, null);
    if (res.ok && body?.ok) return { ok: true };
    // `capacity` is set only for the pool-is-full shapes (`sandboxCapacity`); anything else keeps today's no-shell fallback.
    return {
      ok: false, error: body?.error ?? `sandbox open answered ${res.status}`,
      ...(typeof body?.code === 'string' ? { code: body.code } : {}),
      ...(isSandboxCapacityFailure({ status: res.status, text }) ? { capacity: true as const } : {}),
    };
  } catch (e) {
    const message = errorMessageOf(e);
    return { ok: false, error: message, ...(isSandboxCapacityFailure({ message }) ? { capacity: true as const } : {}) };
  }
}
