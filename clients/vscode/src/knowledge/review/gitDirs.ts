/**
 * Where git keeps a root's refs. A root is not always the repository's top: a monorepo subfolder, a linked worktree
 * (its `.git` is a FILE) and a submodule keep HEAD and the reflog in one directory and the branch refs in another
 * (the "common" dir). `git rev-parse` answers for all of them, so no `.git` layout is assumed.
 *
 * No `vscode`: the shared `runGit` (`execFile`, no shell, window hidden; started through the one git start gate).
 */

import { resolve } from "node:path";
import { runGit } from "@builderforce/agent-tools/node-git-history";

export interface GitDirs {
  /** This working tree's git dir: its HEAD and `logs/HEAD` (per worktree). */
  gitDir: string;
  /** The shared git dir: `refs/heads/**` (the same as `gitDir` outside a linked worktree). */
  commonDir: string;
}

const NOT_A_REPOSITORY = /not a git repository/i;

/** The git dirs of the repository `rootPath` is in; undefined when it is in none (or git is not installed). */
export async function gitDirsOf(rootPath: string, onError: (error: unknown) => void): Promise<GitDirs | undefined> {
  const run = await runGit(rootPath, ["rev-parse", "--absolute-git-dir", "--git-common-dir"], { timeoutMs: 10_000 });
  if (run.stdout === undefined) {
    // "Not a repository" and "git not installed" are answers (no repository), not failures; anything else is reported.
    const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
    if (code !== "ENOENT" && !NOT_A_REPOSITORY.test(String(run.stderr ?? ""))) onError(run.error ?? new Error(`git rev-parse failed (${run.failure ?? "error"})`));
    return undefined;
  }
  const [gitDir, common] = run.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!gitDir) return undefined;
  // `--git-common-dir` may be relative to the working directory.
  return { gitDir, commonDir: common ? resolve(rootPath, common) : gitDir };
}
