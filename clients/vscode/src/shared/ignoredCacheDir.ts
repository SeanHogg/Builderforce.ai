/**
 * The workspace's CACHE folder — `.builderforce/cache/` — made git-ignored before anything
 * is written under it. ONE helper for every writer (the run-delta analyzer cache, the
 * before trees, a sub-agent's collected data): each used to write its own `*` ignore file.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { WORKSPACE_SKIP_DIRS } from "@builderforce/code/walk";
/** The cache folder, relative to the workspace root. */
export const CACHE_DIR = [".builderforce", "cache"] as const;

/**
 * The folders no workspace file scan walks into: EVERY ecosystem's dependency / build / VCS folder (the ONE shared skip list,
 * `WORKSPACE_SKIP_DIRS`: unconditional names only, since a glob cannot check a marker file, so `packages`, `bin`, … are never in it)
 * and our own cache root. Deduplicated and sorted, so the glob is stable.
 */
export const SCAN_EXCLUDED_FOLDERS: readonly string[] = [...new Set([...WORKSPACE_SKIP_DIRS, CACHE_DIR[0]])].sort();

/** The `**\/{a,b,…}/**` exclude glob for `findFiles`: {@link SCAN_EXCLUDED_FOLDERS} plus any `extra` folder names. */
export function excludeGlob(...extra: string[]): string {
  return `**/{${[...new Set([...SCAN_EXCLUDED_FOLDERS, ...extra])].join(",")}}/**`;
}

/**
 * Create `<root>/.builderforce/cache/<sub…>` and make sure `.builderforce/cache/.gitignore`
 * ignores everything in it. An existing ignore file is left alone (`wx`); any other write
 * failure is thrown — a cache that git would pick up must not be written silently.
 */
export async function ensureIgnoredCacheDir(root: string, ...sub: string[]): Promise<string> {
  const cache = path.join(root, ...CACHE_DIR);
  const dir = path.join(cache, ...sub);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(cache, ".gitignore"), "*\n", { flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  return dir;
}
