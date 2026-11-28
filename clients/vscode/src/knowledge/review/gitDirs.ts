/**
 * Where git keeps a root's refs. A root is not always the repository's top: a monorepo subfolder, a linked worktree
 * (its `.git` is a FILE) and a submodule keep HEAD and the reflog in one directory and the branch refs in another
 * (the "common" dir). `git rev-parse` answers for all of them, so no `.git` layout is assumed.
 *
 * No `vscode`: `execFile` (no shell) with the window hidden.
 */

import { execFile } from "node:child_process";
import { resolve } from "node:path";

export interface GitDirs {
  /** This working tree's git dir: its HEAD and `logs/HEAD` (per worktree). */
  gitDir: string;
  /** The shared git dir: `refs/heads/**` (the same as `gitDir` outside a linked worktree). */
  commonDir: string;
}

const NOT_A_REPOSITORY = /not a git repository/i;

/** The git dirs of the repository `rootPath` is in; undefined when it is in none (or git is not installed). */
export function gitDirsOf(rootPath: string, onError: (error: unknown) => void): Promise<GitDirs | undefined> {
  return new Promise((done) => {
    execFile("git", ["rev-parse", "--absolute-git-dir", "--git-common-dir"], { cwd: rootPath, windowsHide: true, timeout: 10_000 }, (error, stdout, stderr) => {
      if (error) {
        // "Not a repository" and "git not installed" are answers (no repository), not failures; anything else is reported.
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== "ENOENT" && !NOT_A_REPOSITORY.test(String(stderr))) onError(error);
        done(undefined);
        return;
      }
      const [gitDir, common] = String(stdout).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!gitDir) { done(undefined); return; }
      // `--git-common-dir` may be relative to the working directory.
      done({ gitDir, commonDir: common ? resolve(rootPath, common) : gitDir });
    });
  });
}
