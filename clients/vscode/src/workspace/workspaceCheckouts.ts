/**
 * The git checkouts under the open folder — the candidates when the folder CONTAINS
 * repositories rather than being one. ONE walker (`walkCheckouts`) behind every view of it:
 * `listCheckouts` (top level, for the run's default-repo resolution `runDefaultRepo.ts` and
 * `review_ticket_branches`' remedy) and `discoverCheckouts` (bounded depth, for the
 * `.builderforce/` scopes in `builderforceScopes.ts`), so they can never disagree about which
 * checkouts exist.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { EDITOR_WORKSPACE_SKIP_DIRS } from "./hostSkipDirs";

/** Is `dir` itself a checkout (a `.git` directory, or the file a worktree/submodule has)? */
export function isCheckout(dir: string): Promise<boolean> {
  return fs.stat(path.join(dir, ".git")).then(() => true, () => false);
}

export interface CheckoutWalk {
  /** Root-relative POSIX paths, in the order the walk found them (directory order). */
  checkouts: string[];
  /** Absolute paths of every directory whose listing the walk read (the root included). */
  visited: string[];
}

/**
 * Bounded walk from `root` for checkouts. Dot-dirs and `node_modules` are never entered; below
 * the top level the shared host skip list applies too (a top-level folder may legitimately be
 * called `vendor` or `build`, so there it does not). A found checkout is NOT descended into:
 * its own subfolders are the repository's business.
 */
export async function walkCheckouts(root: string, maxDepth: number): Promise<CheckoutWalk> {
  const checkouts: string[] = [];
  const visited: string[] = [];
  const visit = async (dir: string, rel: string, depth: number): Promise<void> => {
    visited.push(dir);
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules") continue;
      if (depth > 1 && EDITOR_WORKSPACE_SKIP_DIRS.has(e.name)) continue;
      const abs = path.join(dir, e.name);
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (await isCheckout(abs)) checkouts.push(childRel);
      else if (depth < maxDepth) await visit(abs, childRel, depth + 1);
    }
  };
  await visit(root, "", 1);
  return { checkouts, visited };
}

/** Every checkout within `maxDepth` levels of `root` (default 3), sorted, root-relative POSIX paths. */
export async function discoverCheckouts(root: string, opts: { maxDepth?: number } = {}): Promise<string[]> {
  const { checkouts } = await walkCheckouts(root, opts.maxDepth ?? 3);
  return checkouts.sort();
}

/**
 * The immediate subdirectories of `root` that are git checkouts, in DIRECTORY order (not
 * sorted — that is this function's long-standing contract, which its callers' tests pin).
 */
export async function listCheckouts(root: string): Promise<string[]> {
  return (await walkCheckouts(root, 1)).checkouts;
}
