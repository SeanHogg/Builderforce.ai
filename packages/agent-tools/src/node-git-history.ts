/**
 * node-git-history.ts — the Node implementation of the review's `HistoryPort` over
 * `git log` (PRD 38, Option B+ Contract 1: the `churn` badge; P4: `coChange`). Node-only
 * (`child_process`): the package root and `./knowledge` never import it.
 *
 * One `git log -z --no-renames --name-status --full-diff --since=<n>.days --max-count=<m> --format=${HISTORY_FORMAT} -- .`
 * per call, run in the reviewed folder (so only its commits) and parsed as it streams. `-z`
 * names are NUL-terminated and never quoted, so every name is its real self. Paths come back
 * repo-relative (`--full-diff`: every file of the commit, for its `fileCount`) and are made
 * root-relative by the folder's `--show-prefix`. Not a git repository, no git, a failed run: no
 * port / an empty list — never a throw into the review. A run that hits the timeout, and a
 * history that hits the commit cap inside churn's window, are reported through `onWarn`.
 */

import { execFile, spawn } from "node:child_process";
import { toPosixPath } from "@builderforce/code/walk";
import { churnCapWarning, type HistoryCommit, type HistoryPort } from "./knowledge/historyPort.js";

const MAX_BUFFER = 256 * 1024 * 1024;
const TIMEOUT_MS = 60_000;

/**
 * The marker that starts every commit header line of a `git log --name-only` we parse: a RECORD SEPARATOR (U+001E,
 * `%x1e` in `--format`). A path can never start with it — git C-quotes any path holding a control character, even with
 * `core.quotepath=false` — so a header is never confused with a file. (A bare `%H` was: a file named with 40–64 hex
 * characters read as a commit separator, and `@@@` is a legal file name.)
 */
export const COMMIT_MARK = "\u001e";

/** Separates the author name from the subject (a UNIT SEPARATOR, `%x1f`: names and subjects may hold `|`). */
export const AUTHOR_END = "\u001f";

/** A control character as a git `--format` escape (`%xNN`), so each `--format` below is spelled from the constants the parsers read. */
const formatEscape = (char: string): string => `%x${char.charCodeAt(0).toString(16).padStart(2, "0")}`;

/** Separates the sha from its parents (a GROUP SEPARATOR, `%x1d`) in a `recentCommits` header: `%H<GS>%P`. */
export const PARENT_SEP = "\u001d";

/** The compact history header includes explicit agent trailers, separated from the subject. */
export const RECENT_COMMITS_FORMAT = `${formatEscape(COMMIT_MARK)}%H${formatEscape(PARENT_SEP)}%P|%cI|%an${formatEscape(AUTHOR_END)}%s${formatEscape(AUTHOR_END)}%(trailers:key=Agent-Id,key=BuilderForce-Agent,valueonly,separator=%x1d)`;

const AUTHOR_IDENTITY_FORMAT = `${formatEscape(COMMIT_MARK)}%H|%aI|%an <%ae>${formatEscape(AUTHOR_END)}%s`;

/**
 * THE `--format` of the history port's `-z` log, read back by `commitFilesParser`: `<RS><US>%cI<US>%H<US>%an<US>%ae<US>%s`
 * (committer time, what `--since` filters on; then the commit's identity for the code dossier).
 */
export const HISTORY_FORMAT = `${formatEscape(COMMIT_MARK)}${["", "%cI", "%H", "%an", "%ae", "%s"].join(formatEscape(AUTHOR_END))}`;

/** One line of `git log` output with only its terminator removed — a path may legally begin or end with spaces. */
const logLines = (log: string): string[] => log.split(/\r?\n/);

export interface GitHistoryOptions {
  /** Told when a `git` run did not finish (timeout / too much output), so an empty churn is not read as "quiet". */
  onWarn?(message: string): void;
}

export interface GitRun {
  stdout?: string;
  stderr?: string;
  /** Why it produced nothing, when it did not. */
  failure?: "timeout" | "buffer" | "error";
  /** The error behind a failure (its `code`: `ENOENT` when git is not installed, else the exit code), for a caller that tells them apart. */
  error?: unknown;
}

/** What starts one git process: `execFile("git", args, options, callback)` by default; a test injects its own. */
export type GitExec = (
  args: string[],
  options: { cwd: string; maxBuffer: number; timeout: number; windowsHide: true },
  callback: (error: Error | null, stdout: string, stderr: string) => void,
) => void;

export type GitRunner = (cwd: string, args: string[], opts?: { timeoutMs?: number; maxBuffer?: number }) => Promise<GitRun>;

/**
 * THE git start gate (DEFER-G023): each git process starts on its OWN turn of the event loop. Spawning a process costs the
 * host thread several milliseconds of synchronous work (more on Windows), so three `execFile("git")` started in one tick (a
 * `Promise.all`) were one 68 ms block of the extension host. Through the gate a waiter is released per turn (`setImmediate`, a
 * check-phase callback, schedules the next release, which therefore runs on the NEXT loop iteration), so timers, I/O and input
 * run between two starts. Only the START is serialised: the processes still run concurrently. `turn` is injectable for tests.
 */
export function createGitStartGate(turn: (release: () => void) => void = (release) => { setImmediate(release); }): () => Promise<void> {
  const waiting: Array<() => void> = [];
  let pumping = false;
  const pump = (): void => {
    waiting.shift()?.();
    if (waiting.length > 0) turn(pump);
    else pumping = false;
  };
  return () => new Promise<void>((resolve) => {
    waiting.push(resolve);
    if (!pumping) { pumping = true; turn(pump); }
  });
}

/** The process's ONE gate: every git start in the host (this runner, the streaming log, and the hosts' own git spawns) awaits it. */
export const gitStartTurn = createGitStartGate();

const execGit: GitExec = (args, options, callback) => { execFile("git", args, options, callback); };

/** A {@link GitRunner} over an injectable exec and gate (tests); {@link runGit} is the host's one. */
export function createGitRunner(deps: { exec?: GitExec; startTurn?: () => Promise<void> } = {}): GitRunner {
  const exec = deps.exec ?? execGit;
  const startTurn = deps.startTurn ?? gitStartTurn;
  return async (cwd, args, opts = {}) => {
    await startTurn();
    return new Promise<GitRun>((resolve) => {
      try {
        exec(["-c", "core.quotepath=false", ...args], { cwd, maxBuffer: opts.maxBuffer ?? MAX_BUFFER, timeout: opts.timeoutMs ?? TIMEOUT_MS, windowsHide: true }, (error, stdout, stderr) => {
          if (!error) return resolve({ stdout, stderr });
          const e = error as NodeJS.ErrnoException & { killed?: boolean };
          resolve({ stderr, error, failure: e.killed ? "timeout" : e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ? "buffer" : "error" });
        });
      } catch (error) {
        resolve({ failure: "error", error }); // a spawn that throws (a bad cwd) is reported as the run's failure
      }
    });
  };
}

/**
 * THE git exec wrapper (history, churn, the knowledge fixes and the hosts' plain git queries all use it): `git` in `cwd` with
 * `core.quotepath=false`, started through {@link gitStartTurn}. `stdout` is set only on success; a failure says why.
 */
export const runGit: GitRunner = createGitRunner();
const git = runGit;

import type { RecentCommit } from './knowledge/worldHistory.js';
export type { RecentCommit };


/** `git log --format=${RECENT_COMMITS_FORMAT} --name-only` output as commits (a header with no author separator is the older `%H|%cI|%s`). Pure. */
export function parseRecentCommits(log: string): RecentCommit[] {
  const commits: RecentCommit[] = [];
  let current: RecentCommit | undefined;
  for (const line of logLines(log)) {
    if (!line) continue;
    if (line.startsWith(COMMIT_MARK)) {
      const body = line.slice(COMMIT_MARK.length);
      const first = body.indexOf("|");
      const second = body.indexOf("|", first + 1);
      if (first < 0 || second < 0) { current = undefined; continue; }
      const rest = body.slice(second + 1);
      const split = rest.indexOf(AUTHOR_END);
      const author = split > 0 ? rest.slice(0, split).trim() : "";
      const [sha = "", parents = ""] = body.slice(0, first).split(PARENT_SEP);
      const parent = parents.split(" ")[0] ?? "";
      const [title = "", trailer = ""] = (split >= 0 ? rest.slice(split + 1) : rest).split(AUTHOR_END);
      const agentIds = [...new Set(trailer.split(PARENT_SEP).map(id => id.trim()).filter(Boolean))];
      current = {
        sha, at: body.slice(first + 1, second), title, paths: [],
        ...(agentIds.length ? { agentIds } : {}),
        ...(author ? { author } : {}),
        ...(parent ? { parent } : {}),
      };
      commits.push(current);
      continue;
    }
    current?.paths.push(toPosixPath(line));
  }
  return commits;
}

/**
 * The last `count` commits touching the folder at `rootDir` (`-- .`, so a sub-folder root sees
 * only its own history), paths root-relative. Not a git work tree or a failed run: none, with
 * the reason through `onWarn` for a run that did not finish.
 */
export async function recentCommits(rootDir: string, count: number, options: GitHistoryOptions = {}): Promise<RecentCommit[]> {
  const history = await readRecentCommits(rootDir, count);
  if ("commits" in history) return history.commits;
  if (history.failure === "timeout") options.onWarn?.(`git log did not finish within ${TIMEOUT_MS / 1000}s: history is missing.`);
  return [];
}

export async function readRecentCommits(rootDir: string, count: number, options: {
  /** A null path selects the entire repository, with repository-relative paths. */
  path?: string | null;
  author?: string;
  /** Include the author email and use author time for the legacy history summary. */
  authorIdentity?: boolean;
  /** Use repository-relative paths even when a subdirectory is selected. */
  repoRelative?: boolean;
  timeoutMs?: number;
  maxBuffer?: number;
} = {}): Promise<{ commits: RecentCommit[] } | GitRun> {
  const args = ["log", `--max-count=${Math.max(1, Math.floor(count))}`, "--name-only",
    `--format=${options.authorIdentity ? AUTHOR_IDENTITY_FORMAT : RECENT_COMMITS_FORMAT}`];
  if (options.author) args.push(`--author=${options.author}`);
  if (options.path !== null) {
    if (!options.repoRelative) args.push("--relative");
    args.push("--", options.path ?? ".");
  }
  const run = await git(rootDir, args, options);
  return run.stdout === undefined ? run : { commits: parseRecentCommits(run.stdout) };
}

/** A header token of the `-z` history log: the marker, the `%cI` time, then (when read) sha, author name, email and subject. A leading newline when it follows a commit. */
const HISTORY_HEADER = new RegExp(
  `^\\n?${COMMIT_MARK}${AUTHOR_END}(\\d{4}-\\d\\d-\\d\\dT[^\\n${AUTHOR_END}]*)(?:${AUTHOR_END}([^${AUTHOR_END}]*)${AUTHOR_END}([^${AUTHOR_END}]*)${AUTHOR_END}([^${AUTHOR_END}]*)${AUTHOR_END}([^\\n]*))?$`,
);
/** The status letter of a file the commit created. */
const ADDED_STATUS = "A";

/** Reads `git log -z --full-diff --format=${HISTORY_FORMAT}` output (`--name-only` or `--name-status`) chunk by chunk, as commits in log order. */
export interface CommitFilesParser {
  push(chunk: string): void;
  end(): HistoryCommit[];
}

export interface CommitFilesOptions {
  /** The log is `--name-status --no-renames`: each name follows its status letter, and created files are reported. */
  status?: boolean;
}

interface ParsedCommit {
  at: string; sha?: string; name?: string; email?: string; subject?: string;
  all: Set<string>; inRoot: Set<string>; added: Set<string>;
}

function toHistoryCommit(c: ParsedCommit): HistoryCommit {
  return {
    at: c.at, paths: [...c.inRoot], fileCount: c.all.size,
    ...(c.sha ? { sha: c.sha } : {}),
    ...(c.name || c.email ? { author: { name: c.name ?? "", email: c.email ?? "" } } : {}),
    ...(c.subject ? { subject: c.subject } : {}),
    ...(c.added.size > 0 ? { added: [...c.added] } : {}),
  };
}

/**
 * The streaming reader of the history log. With `-z` every name is NUL-terminated and never quoted, so a name holding `"`,
 * `\` or a newline is itself. The first token after a header carries the newline git puts after a format line. Paths are
 * repo-relative; `prefix` (the root's `git rev-parse --show-prefix`, `/`-ended or empty) is stripped from those inside the
 * root and the rest are dropped, while `fileCount` counts every distinct file of the commit.
 */
export function commitFilesParser(prefix = "", options: CommitFilesOptions = {}): CommitFilesParser {
  const out: ParsedCommit[] = [];
  let current: ParsedCommit | undefined;
  let afterHeader = false;
  let status: string | undefined;
  let pending = "";
  const token = (raw: string): void => {
    const header = HISTORY_HEADER.exec(raw);
    if (header) {
      const [, at = "", sha, name, email, subject] = header;
      current = { at, sha, name, email, subject, all: new Set(), inRoot: new Set(), added: new Set() };
      out.push(current);
      afterHeader = true;
      status = undefined;
      return;
    }
    const text = afterHeader && raw.startsWith("\n") ? raw.slice(1) : raw;
    afterHeader = false;
    if (!current || !text) return;
    if (options.status && status === undefined) { status = text; return; }
    const created = status === ADDED_STATUS;
    status = undefined;
    current.all.add(text);
    if (!text.startsWith(prefix) || text.length <= prefix.length) return;
    const path = text.slice(prefix.length);
    current.inRoot.add(path);
    if (created) current.added.add(path);
  };
  return {
    push(chunk) {
      const parts = (pending + chunk).split("\0");
      pending = parts.pop()!;
      for (const part of parts) token(part);
    },
    end() {
      if (pending) token(pending);
      pending = "";
      return out.map(toHistoryCommit);
    },
  };
}

/** {@link commitFilesParser} over a whole log. Pure. */
export function parseCommitFiles(log: string, prefix = ""): HistoryCommit[] {
  const parser = commitFilesParser(prefix);
  parser.push(log);
  return parser.end();
}

type StreamedHistory = { commits: HistoryCommit[] } | { failure: "timeout" | "buffer" | "error" };

/** Runs the history `git log` in `cwd` (started through the one gate), parsing stdout as it arrives; never holds the whole output as one string. */
async function streamHistory(cwd: string, args: string[], prefix: string, options: CommitFilesOptions): Promise<StreamedHistory> {
  await gitStartTurn();
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: StreamedHistory): void => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn("git", ["-c", "core.quotepath=false", ...args], { cwd, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return resolve({ failure: "error" });
    }
    const parser = commitFilesParser(prefix, options);
    let bytes = 0;
    const timer = setTimeout(() => { child.kill(); finish({ failure: "timeout" }); }, TIMEOUT_MS);
    child.stdout!.setEncoding("utf8");
    child.stdout!.on("data", (chunk: string) => {
      if (done) return;
      bytes += chunk.length;
      if (bytes > MAX_BUFFER) { child.kill(); finish({ failure: "buffer" }); return; }
      parser.push(chunk);
    });
    child.on("error", () => finish({ failure: "error" }));
    child.on("close", (code) => finish(code === 0 ? { commits: parser.end() } : { failure: "error" }));
  });
}

/** The history port for `rootDir`, or undefined when it is not inside a git work tree. */
export async function gitHistoryPort(rootDir: string, options: GitHistoryOptions = {}): Promise<HistoryPort | undefined> {
  const inside = await git(rootDir, ["rev-parse", "--is-inside-work-tree", "--show-prefix"]);
  const [flag, prefix = ""] = (inside.stdout ?? "").split(/\r?\n/);
  if (flag?.trim() !== "true") return undefined;
  return {
    async commits(sinceDays, maxCommits) {
      const days = Math.max(1, Math.floor(sinceDays));
      const max = Math.max(1, Math.floor(maxCommits));
      // `-- .` picks the root's commits; `--full-diff` lists ALL their files (repo-relative) so the bulk cut sees the whole
      // commit; `--no-renames` names both sides of a move, as files, never a rename pair.
      const run = await streamHistory(rootDir, [
        "log", "-z", "--no-renames", "--name-status", "--full-diff", `--since=${days}.days`, `--max-count=${max}`, `--format=${HISTORY_FORMAT}`, "--", ".",
      ], prefix, { status: true });
      if ("failure" in run) {
        if (run.failure === "timeout") options.onWarn?.(`git log did not finish within ${TIMEOUT_MS / 1000}s: history (churn, co-change) is missing, not zero.`);
        else if (run.failure === "buffer") options.onWarn?.("git log produced too much output: history (churn, co-change) is missing, not zero.");
        return [];
      }
      const capped = churnCapWarning(run.commits, max);
      if (capped) options.onWarn?.(capped);
      return run.commits;
    },
  };
}
