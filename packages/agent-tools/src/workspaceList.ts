/**
 * workspaceList.ts - the `list_files` walk over a {@link WorkspaceFs}, ported from the VS Code
 * provider (`localCapabilities.walkFiles` + `summarizeDirs`), the most complete copy: breadth-first
 * (shallow files are collected before the budget is spent deep in one subtree), the glob applied
 * DURING the walk (so the budget counts matches, not candidates), directories the glob cannot
 * reach pruned, and a big unscoped listing collapsed to a directory summary. Pure.
 */

import { LIST_MAX_FILES, LIST_RETURN_MAX } from "@builderforce/tool-output-policy";
import type { RepoListResult } from "./capabilities.js";
import { dirMayContainGlobMatch, isMarkedSkipDir, matchGlobInScope } from "@builderforce/code/walk";
import type { WorkspaceEntry, WorkspaceFs } from "./workspace.js";

export interface WalkOptions {
  /** The directory (root-relative POSIX, "" = root) the walk starts in. */
  start: string;
  glob?: string;
  /** The scope the glob resolves against (the raw `subdir` argument). */
  scope?: string;
  unbounded?: boolean;
  /** Which directories are entered. Receives the entry's name and its root-relative path. */
  dirFilter: (name: string, path: string) => boolean;
  /** Which files are collected (root-relative path), after the glob. */
  fileFilter?: (path: string) => boolean;
  /** A per-caller file cap, in place of `LIST_MAX_FILES` (`unbounded` still lifts it). */
  maxFiles?: number;
  /** Directories more than this many levels below `start` are neither collected nor entered. */
  maxDepth?: number;
  /** At most this many directories are listed (the start counts); more queued ⇒ `truncated`. */
  maxDirs?: number;
  /**
   * Called with each listed directory's entries; returns the entries to process. Returning `[]` drops
   * the directory wholesale (a nested checkout); dropping only its subdirectories prunes the descent.
   */
  filterEntries?: (dir: string, entries: WorkspaceEntry[]) => WorkspaceEntry[];
  /** A NESTED directory that could not be listed (the start failing always throws). Absent: skipped. */
  onError?: (dir: string, error: unknown) => void;
}

/** What a walk found: the files (sorted), the directories entered (breadth-first discovery order), and whether a cap stopped it. */
export interface WalkResult {
  paths: string[];
  dirs: string[];
  truncated: boolean;
}

const depthOf = (p: string): number => (p === "" ? 0 : p.split("/").length);
const baseName = (p: string): string => p.slice(p.lastIndexOf("/") + 1);

/**
 * A {@link WalkOptions.filterEntries} that drops the marker-conditioned dependency folders of the ONE skip list (`bin`/`obj` beside a
 * `.csproj`, `vendor` beside `composer.json`, `target` beside `Cargo.toml`, …): a name rule alone cannot see them, so a listing walked
 * every file of a .NET build output and the repo graph read them all.
 */
export function withoutMarkedSkipDirs(_dir: string, entries: WorkspaceEntry[]): WorkspaceEntry[] {
  const siblings = entries.map((entry) => baseName(entry.path));
  return entries.filter((entry) => entry.kind !== "dir" || !isMarkedSkipDir(baseName(entry.path), siblings));
}
const byPath = (a: WorkspaceEntry, b: WorkspaceEntry): number => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

/** Collect errors alongside entries so a later failure cannot overtake an earlier directory. */
async function listDirectory(fs: WorkspaceFs, dir: string) {
  const entries: WorkspaceEntry[] = [];
  try {
    for await (const entry of fs.list(dir, {})) entries.push(entry);
    return { entries };
  } catch (error) {
    return { error };
  }
}

/** Collect root-relative file paths from `start`, bounded and sorted. */
export async function walkWorkspace(fs: WorkspaceFs, o: WalkOptions): Promise<WalkResult> {
  const cap = o.unbounded ? Number.POSITIVE_INFINITY : (o.maxFiles ?? LIST_MAX_FILES);
  const maxDirs = o.maxDirs ?? Number.POSITIVE_INFINITY;
  const startDepth = depthOf(o.start);
  const out: string[] = [];
  const dirs: string[] = [];
  const queue: string[] = [o.start];
  let truncated = false;
  let listed = 0;
  const width = fs.parallelList ? 4 : 1;
  let batch: Awaited<ReturnType<typeof listDirectory>>[] = [];
  let batchStart = 0;
  // A read index, not `shift()`: shifting an array of thousands of queued folders is O(n) each, O(n²) over a large tree.
  for (let head = 0; head < queue.length; head++) {
    if (out.length >= cap || listed >= maxDirs) { truncated = true; break; }
    const dir = queue[head] ?? "";
    if (head === batchStart + batch.length) {
      batchStart = head;
      const count = Math.min(width, maxDirs - listed, queue.length - head);
      batch = count <= 1 ? [await listDirectory(fs, dir)]
        : await Promise.all(queue.slice(head, head + count).map(path => listDirectory(fs, path)));
    }
    const result = batch[head - batchStart]!;
    if ("error" in result) {
      // The directory the caller NAMED failing is the caller's answer; a nested one is reported and skipped.
      if (head === 0) throw result.error;
      o.onError?.(dir, result.error);
      continue;
    }
    let entries = result.entries;
    listed++;
    entries.sort(byPath);
    if (o.filterEntries) entries = o.filterEntries(dir, entries);
    for (const entry of entries) {
      if (entry.kind === "dir") {
        const name = entry.path.split("/").pop() ?? entry.path;
        if (!o.dirFilter(name, entry.path)) continue;
        if (o.maxDepth !== undefined && depthOf(entry.path) - startDepth > o.maxDepth) {
          // A directory at the depth limit still reports its immediate `.git` as a repo marker: noted, never entered.
          if (name === ".git" && depthOf(entry.path) - startDepth === o.maxDepth + 1) dirs.push(entry.path);
          continue;
        }
        // Prune directories the glob cannot reach so the match budget is not spent on unrelated trees.
        if (o.glob && !dirMayContainGlobMatch(entry.path, o.glob, o.scope)) continue;
        dirs.push(entry.path);
        queue.push(entry.path);
      } else {
        if (o.glob && !matchGlobInScope(entry.path, o.glob, o.scope)) continue;
        if (o.fileFilter && !o.fileFilter(entry.path)) continue;
        if (out.length >= cap) { truncated = true; break; }
        out.push(entry.path);
      }
    }
  }
  return { paths: out.sort((a, b) => a.localeCompare(b)), dirs, truncated };
}

/**
 * Collapse a large listing to the deduped directory prefixes just below the listed folder
 * (trailing "/"), so an over-broad `list_files` returns a scoping map instead of thousands of
 * paths. Files directly at the listed folder are kept (a root doc stays discoverable).
 */
export function summarizeDirs(paths: string[], subdir?: string): string[] {
  const baseDepth = subdir ? subdir.split("/").filter(Boolean).length : 0;
  const depth = baseDepth + 2; // up to two levels below the listed folder
  const dirs = new Set<string>();
  for (const p of paths) {
    const segs = p.split("/");
    if (segs.length <= 1) { dirs.add(p); continue; }
    const cut = Math.min(depth, segs.length - 1);
    dirs.add(`${segs.slice(0, cut).join("/")}/`);
  }
  return [...dirs].sort().slice(0, LIST_RETURN_MAX);
}

/** The `list_files` result for a finished walk: a glob returns every match, a big plain listing the summary. */
export function listingResult(found: { paths: string[]; truncated: boolean }, glob: string | undefined, subdir: string | undefined, unbounded: boolean): RepoListResult {
  if (glob || unbounded || found.paths.length <= LIST_RETURN_MAX) return { ok: true, paths: found.paths, truncated: found.truncated };
  return { ok: true, paths: summarizeDirs(found.paths, subdir), truncated: true };
}
