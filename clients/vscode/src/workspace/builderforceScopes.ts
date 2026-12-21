/**
 * The `.builderforce/` SCOPES of the open folder: where committed directives and scan output
 * live. A repository is one scope. A CONTAINER (a folder that is not itself a checkout but
 * holds checkouts — `workspaceCheckouts.ts`) is its own scope plus one per checkout, so each
 * repository's own `.builderforce/` is read and written in that repository.
 *
 * No `vscode` import. The result is cached per open folder by a version token — the mtimes of
 * the directories the discovery walk read — so a run costs a handful of `stat`s instead of a
 * re-walk, and a checkout added or removed (which touches a listed directory) invalidates it.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { isCheckout, walkCheckouts } from "./workspaceCheckouts";

export interface BuilderforceScope {
  root: string;
  /** '' for the open folder, else the root-relative POSIX path of the checkout. */
  rel: string;
  kind: "folder" | "checkout";
}

/** How deep below a container its checkouts are looked for. */
const SCOPE_DEPTH = 3;

interface Cached {
  token: string;
  visited: string[];
  scopes: BuilderforceScope[];
}

const cache = new Map<string, Cached>();

export const folderScope = (root: string): BuilderforceScope => ({ root, rel: "", kind: "folder" });

/** One `stat` per directory the walk read; a vanished directory has a token of its own. */
async function tokenOf(dirs: readonly string[]): Promise<string> {
  const mtimes = await Promise.all(dirs.map((d) => fs.stat(d).then((s) => String(s.mtimeMs), () => "gone")));
  return mtimes.join("|");
}

export async function builderforceScopes(openRoot: string): Promise<BuilderforceScope[]> {
  if (!openRoot) return [];
  const hit = cache.get(openRoot);
  // The marker and the version token are independent. A checkout always wins.
  const [checkout, token] = await Promise.all([isCheckout(openRoot), hit && tokenOf(hit.visited)]);
  if (checkout) {
    cache.delete(openRoot);
    return [folderScope(openRoot)];
  }
  if (hit && hit.token === token) return hit.scopes;

  const { checkouts, visited } = await walkCheckouts(openRoot, SCOPE_DEPTH);
  const scopes: BuilderforceScope[] = [folderScope(openRoot), ...checkouts.sort().map((rel): BuilderforceScope => ({ root: path.join(openRoot, ...rel.split("/")), rel, kind: "checkout" }))];
  cache.set(openRoot, { token: await tokenOf(visited), visited, scopes });
  return scopes;
}

/** Forget every cached discovery — a test, or a workspace switch. */
export function resetBuilderforceScopesCache(): void {
  cache.clear();
}
