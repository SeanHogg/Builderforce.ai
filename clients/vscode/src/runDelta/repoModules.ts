/**
 * Which root's path aliases resolve a run's side FileFacts (PRD 41 §B3): the side facts are keyed in REPO space, so their
 * imports resolve with the REPOSITORY's own aliases (its tsconfig/jsconfig `paths`, read by `rootModules` at the repo
 * root) — not the knowledge folder's. When the repository IS the knowledge folder the folder's aliases already are repo
 * space; a repository nested in the folder (or above it) has its own.
 */

import type { RepoPlacement } from "./repoPlacement";
import { toPosixPath } from "@seanhogg/builderforce-code/walk";

/** The `rootModules` root of the repository's own aliases, or undefined when the knowledge folder's serve (same root). */
export function repoModulesRoot(
  placement: RepoPlacement, repoRoot: string, knowledgeRoot: { rootId: string; title: string },
): { rootId: string; rootPath: string; title: string } | undefined {
  if (!placement.add && !placement.strip) return undefined;
  const rootPath = toPosixPath(repoRoot).replace(/\/+$/, "");
  return { rootId: `${knowledgeRoot.rootId}::repo:${rootPath}`, rootPath, title: knowledgeRoot.title };
}
