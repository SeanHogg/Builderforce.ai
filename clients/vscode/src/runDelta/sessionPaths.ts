/**
 * Where a session's files are: the session's SCOPE inside a repository, as a predicate over repo-relative POSIX paths.
 *
 *   - explicit `paths` (absolute, or relative to the workspace root the agent works in): exactly those files;
 *   - no `paths`, workspace root a subfolder of a larger repository: that subtree (the agent's project), not the whole repo;
 *   - no `paths`, workspace root IS the repository: every file.
 *
 * Both roots and every path are `realpath`ed before they are compared: a symlinked, junctioned or `subst`ed workspace would
 * otherwise put every path "outside" the repository. A path that does not exist (deleted by the session) resolves through its
 * nearest existing parent.
 */

import { realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { isPathInside, toPosixRel } from "@builderforce/agent-tools/node-path";

export interface SessionScope {
  has(relativePath: string): boolean;
  /** The explicit files, repo-relative (absent: a subtree or the whole repository). */
  paths?: string[];
}

/** `realpath`, resolving a path that does not exist (any more) through its nearest existing parent. */
export async function realpathLoose(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    const parent = dirname(path);
    if ((error as NodeJS.ErrnoException).code !== "ENOENT" || parent === path) throw error;
    return resolve(await realpathLoose(parent), basename(path));
  }
}

export async function sessionScope(workspaceRoot: string, repoRoot: string, paths: readonly string[] | undefined): Promise<SessionScope> {
  const [repo, workspace] = await Promise.all([realpathLoose(repoRoot), realpathLoose(workspaceRoot)]);
  if (paths) {
    const files = new Set<string>();
    for (const p of paths) {
      const real = await realpathLoose(isAbsolute(p) ? resolve(p) : resolve(workspace, p));
      if (isPathInside(repo, real)) files.add(toPosixRel(repo, real));
    }
    return { has: (rel) => files.has(rel), paths: [...files] };
  }
  const subtree = isPathInside(repo, workspace) ? toPosixRel(repo, workspace) : "";
  if (!subtree) return { has: () => true };
  return { has: (rel) => rel === subtree || rel.startsWith(`${subtree}/`) };
}
