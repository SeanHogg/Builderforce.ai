import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { SessionWorktree } from "../config/sessions/types.js";
import { type CommandOptions, runCommandWithTimeout } from "../process/exec.js";
import {
  GIT_COMMIT_MESSAGE_MAX_LENGTH,
  GIT_REMOTE_NAME_PATTERN,
} from "../sessions/worktree-limits.js";

/**
 * The only module that runs git on behalf of sessions. Every invocation is an argv array
 * (never a shell string); every caller-supplied value is validated before it reaches git.
 */

export type RunCommand = (
  argv: string[],
  options: CommandOptions,
) => Promise<{ stdout: string; stderr: string; code: number | null }>;

export type SessionWorktreeDiff = {
  diff: string;
  files: string[];
  truncated: boolean;
};

export type SessionWorktreeCommitResult = {
  sha: string;
  branch: string;
  pushed: boolean;
};

export type SessionWorktreeErrorKind = "invalid" | "unavailable";

export class SessionWorktreeError extends Error {
  readonly kind: SessionWorktreeErrorKind;

  constructor(kind: SessionWorktreeErrorKind, message: string) {
    super(message);
    this.name = "SessionWorktreeError";
    this.kind = kind;
  }
}

export const SESSION_WORKTREE_DIFF_MAX_BYTES = 512 * 1024;
const SESSION_WORKTREES_DIR_NAME = "worktrees";
const SESSION_WORKTREE_BRANCH_PREFIX = "bf/";
const DEFAULT_GIT_REMOTE = "origin";

const GIT_TIMEOUT_MS = 30_000;
const GIT_PUSH_TIMEOUT_MS = 120_000;
const GIT_STDERR_MAX_CHARS = 1000;
const BRANCH_ID_MAX_LENGTH = 12;
const BRANCH_SUFFIX_BYTES = 2;
const GIT_SHA_RE = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const REMOTE_NAME_RE = new RegExp(GIT_REMOTE_NAME_PATTERN);
// Fail fast instead of blocking the gateway on an interactive credential prompt.
const NON_INTERACTIVE_GIT_ENV: NodeJS.ProcessEnv = { GIT_TERMINAL_PROMPT: "0" };

type GitResult = Awaited<ReturnType<RunCommand>>;

function invalid(message: string): SessionWorktreeError {
  return new SessionWorktreeError("invalid", message);
}

function truncateGitStderr(stderr: string): string {
  const trimmed = stderr.trim();
  return trimmed.length > GIT_STDERR_MAX_CHARS
    ? `${trimmed.slice(0, GIT_STDERR_MAX_CHARS)}…`
    : trimmed;
}

function gitFailure(action: string, result: GitResult): SessionWorktreeError {
  const detail = truncateGitStderr(result.stderr) || `exit code ${String(result.code)}`;
  return new SessionWorktreeError("unavailable", `git ${action} failed: ${detail}`);
}

async function runGit(
  run: RunCommand,
  args: string[],
  timeoutMs: number = GIT_TIMEOUT_MS,
): Promise<GitResult> {
  return await run(["git", ...args], { timeoutMs, env: NON_INTERACTIVE_GIT_ENV });
}

/** Runs git and returns stdout, throwing an "unavailable" error with git's stderr on failure. */
async function runGitOrThrow(run: RunCommand, action: string, args: string[]): Promise<string> {
  const result = await runGit(run, args);
  if (result.code !== 0) {
    throw gitFailure(action, result);
  }
  return result.stdout;
}

function splitLines(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function assertGitSha(value: string): string {
  if (!GIT_SHA_RE.test(value)) {
    throw invalid(`invalid git commit sha: ${value.slice(0, 80)}`);
  }
  return value;
}

/** Stored branches are always `bf/...`, so they can never be read as a git option. */
function assertSessionBranch(branch: string): string {
  if (!branch.startsWith(SESSION_WORKTREE_BRANCH_PREFIX)) {
    throw invalid(`invalid session worktree branch: ${branch.slice(0, 80)}`);
  }
  return branch;
}

function sanitizeSessionId(sessionId: string): string {
  const sanitized = sessionId.replace(/[^A-Za-z0-9-]/g, "");
  if (!sanitized) {
    throw invalid("sessionId has no characters usable for a worktree name");
  }
  return sanitized;
}

export function resolveSessionWorktreeBranch(sessionId: string): string {
  const id = sanitizeSessionId(sessionId).slice(0, BRANCH_ID_MAX_LENGTH);
  return `${SESSION_WORKTREE_BRANCH_PREFIX}${id}`;
}

export function resolveSessionWorktreePath(stateDir: string, sessionId: string): string {
  const worktreesRoot = path.resolve(stateDir, SESSION_WORKTREES_DIR_NAME);
  const worktreePath = path.resolve(worktreesRoot, sanitizeSessionId(sessionId));
  const relative = path.relative(worktreesRoot, worktreePath);
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw invalid("worktree path escapes the worktrees directory");
  }
  return worktreePath;
}

/** Resolves the top-level directory of the git repository containing `workspaceDir`. */
export async function resolveGitRepoRoot(
  workspaceDir: string,
  run: RunCommand = runCommandWithTimeout,
): Promise<string> {
  const result = await runGit(run, ["-C", workspaceDir, "rev-parse", "--show-toplevel"]);
  const root = result.stdout.trim();
  if (result.code !== 0 || !root) {
    throw invalid("workspace is not a git repository");
  }
  return path.resolve(root);
}

async function branchExists(run: RunCommand, repoRoot: string, branch: string): Promise<boolean> {
  const result = await runGit(run, [
    "-C",
    repoRoot,
    "rev-parse",
    "--verify",
    "--quiet",
    `refs/heads/${branch}`,
  ]);
  return result.code === 0;
}

async function resolveAvailableBranch(
  run: RunCommand,
  repoRoot: string,
  preferred: string,
): Promise<string> {
  if (!(await branchExists(run, repoRoot, preferred))) {
    return preferred;
  }
  const candidate = `${preferred}-${randomBytes(BRANCH_SUFFIX_BYTES).toString("hex")}`;
  if (!(await branchExists(run, repoRoot, candidate))) {
    return candidate;
  }
  throw invalid(`git branch already exists: ${candidate}`);
}

export async function createSessionWorktree(params: {
  repoRoot: string;
  sessionId: string;
  stateDir: string;
  run?: RunCommand;
}): Promise<SessionWorktree> {
  const run = params.run ?? runCommandWithTimeout;
  const { repoRoot } = params;
  const worktreePath = resolveSessionWorktreePath(params.stateDir, params.sessionId);
  const baseSha = await readHeadSha(run, repoRoot);
  const branch = await resolveAvailableBranch(
    run,
    repoRoot,
    resolveSessionWorktreeBranch(params.sessionId),
  );
  await runGitOrThrow(run, "worktree add", [
    "-C",
    repoRoot,
    "worktree",
    "add",
    "-b",
    branch,
    worktreePath,
    baseSha,
  ]);
  return { path: worktreePath, branch, baseSha, repoRoot };
}

/**
 * Removes the worktree directory, discarding uncommitted changes. The branch is kept so
 * anything already committed (and possibly pushed) survives.
 */
export async function removeSessionWorktree(
  worktree: SessionWorktree,
  run: RunCommand = runCommandWithTimeout,
): Promise<void> {
  if (!fs.existsSync(worktree.path)) {
    // Directory already gone (e.g. cleaned up by hand): drop git's stale bookkeeping instead.
    await runGitOrThrow(run, "worktree prune", ["-C", worktree.repoRoot, "worktree", "prune"]);
    return;
  }
  await runGitOrThrow(run, "worktree remove", [
    "-C",
    worktree.repoRoot,
    "worktree",
    "remove",
    "--force",
    worktree.path,
  ]);
}

function capDiff(diff: string): { diff: string; truncated: boolean } {
  const bytes = Buffer.from(diff, "utf8");
  if (bytes.length <= SESSION_WORKTREE_DIFF_MAX_BYTES) {
    return { diff, truncated: false };
  }
  return {
    diff: bytes.subarray(0, SESSION_WORKTREE_DIFF_MAX_BYTES).toString("utf8"),
    truncated: true,
  };
}

/** Diff of one untracked file as an addition. `--no-index` exits 1 when the files differ. */
async function diffUntrackedFile(run: RunCommand, worktreePath: string, file: string): Promise<string> {
  const result = await runGit(run, [
    "-C",
    worktreePath,
    "diff",
    "--no-index",
    "--",
    "/dev/null",
    file,
  ]);
  if (result.code !== 0 && result.code !== 1) {
    throw gitFailure("diff --no-index", result);
  }
  return result.stdout;
}

/**
 * Diff of everything changed (committed or not) since the worktree was created. Untracked files
 * are included as additions and listed in `files`.
 */
export async function diffSessionWorktree(
  worktree: SessionWorktree,
  run: RunCommand = runCommandWithTimeout,
): Promise<SessionWorktreeDiff> {
  const baseSha = assertGitSha(worktree.baseSha);
  const diff = await runGitOrThrow(run, "diff", ["-C", worktree.path, "diff", baseSha, "--"]);
  const changed = await runGitOrThrow(run, "diff --name-only", [
    "-C",
    worktree.path,
    "diff",
    "--name-only",
    baseSha,
    "--",
  ]);
  const untracked = await runGitOrThrow(run, "ls-files", [
    "-C",
    worktree.path,
    "ls-files",
    "--others",
    "--exclude-standard",
  ]);
  const untrackedFiles = splitLines(untracked);
  const untrackedDiffs = await Promise.all(
    untrackedFiles.map((file) => diffUntrackedFile(run, worktree.path, file)),
  );
  const files = Array.from(new Set([...splitLines(changed), ...untrackedFiles])).toSorted();
  return { ...capDiff(`${diff}${untrackedDiffs.join("")}`), files };
}

function validateCommitMessage(message: string): string {
  if (!message.trim()) {
    throw invalid("commit message is required");
  }
  if (message.length > GIT_COMMIT_MESSAGE_MAX_LENGTH) {
    throw invalid(`commit message too long (max ${GIT_COMMIT_MESSAGE_MAX_LENGTH})`);
  }
  if (message.includes("\0")) {
    throw invalid("commit message must not contain NUL characters");
  }
  return message;
}

function validateRemoteName(remote: string | undefined): string {
  const name = remote ?? DEFAULT_GIT_REMOTE;
  if (!REMOTE_NAME_RE.test(name)) {
    throw invalid(`invalid git remote name: ${name.slice(0, 80)}`);
  }
  return name;
}

async function readHeadSha(run: RunCommand, dir: string): Promise<string> {
  const stdout = await runGitOrThrow(run, "rev-parse HEAD", ["-C", dir, "rev-parse", "HEAD"]);
  return assertGitSha(stdout.trim());
}

/**
 * Stages everything (including new files), commits with `message` and pushes the session
 * branch. A clean worktree is not an error: it returns `{ pushed: false }` without pushing.
 */
export async function commitAndPushSessionWorktree(
  worktree: SessionWorktree,
  params: { message: string; remote?: string },
  run: RunCommand = runCommandWithTimeout,
): Promise<SessionWorktreeCommitResult> {
  const message = validateCommitMessage(params.message);
  const remote = validateRemoteName(params.remote);
  const branch = assertSessionBranch(worktree.branch);
  const status = await runGitOrThrow(run, "status", ["-C", worktree.path, "status", "--porcelain"]);
  const dirty = Boolean(status.trim());
  if (!dirty) {
    // Clean tree: still push commits the agent made itself; only an untouched branch is a no-op.
    const headSha = await readHeadSha(run, worktree.path);
    if (headSha === worktree.baseSha) {
      return { sha: headSha, branch, pushed: false };
    }
  }
  // Only configured remotes are accepted; an unknown name would make git treat it as a path/URL.
  const remotes = splitLines(await runGitOrThrow(run, "remote", ["-C", worktree.path, "remote"]));
  if (!remotes.includes(remote)) {
    throw invalid(`unknown git remote: ${remote}`);
  }
  if (dirty) {
    await runGitOrThrow(run, "add", ["-C", worktree.path, "add", "-A"]);
    await runGitOrThrow(run, "commit", ["-C", worktree.path, "commit", "-m", message]);
  }
  const sha = await readHeadSha(run, worktree.path);
  const push = await runGit(
    run,
    ["-C", worktree.path, "push", "-u", remote, branch],
    GIT_PUSH_TIMEOUT_MS,
  );
  if (push.code !== 0) {
    throw gitFailure("push", push);
  }
  return { sha, branch, pushed: true };
}
