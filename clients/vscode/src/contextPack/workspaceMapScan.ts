/**
 * The walk behind the WORKSPACE MAP (`workspaceMap.ts`) and its per-session cache.
 *
 * A bounded breadth-first walk of the open folder for the folders that hold a
 * `package.json`, a lockfile or a `pnpm-workspace.yaml`. It skips what every workspace
 * walk skips (`isSkippedDirName`: node_modules, dist, .git, …), dot folders, and a
 * package's own source/test folders (packages do not nest there).
 *
 * Computed ONCE per root and cached. The cache is checked on each read by one stat pass
 * over what the walk saw: every walked folder (a folder's mtime moves when an entry is
 * added or removed — a new package.json or lockfile) and every manifest, lockfile and
 * workspace file (an edit moves its mtime or size). Any change ⇒ the next read re-walks.
 *
 * Pure Node (no `vscode` import), so the test drives it over a fixture tree.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { isSkippedDirName } from "@builderforce/code/walk";
import { walkWorkspace } from "@builderforce/agent-tools/workspace";
import { nodeWorkspaceFs } from "@builderforce/agent-tools/node-workspace";
import { lastScannedWorkspaceMap, publishWorkspaceMap } from "./scannedWorkspaceMap";
import { hostLog } from "../host/hostLog";
import { LOCKFILE_MANAGERS, PNPM_WORKSPACE_FILE, readPackageJson, renderWorkspaceMap, type PackageDir } from "./workspaceMap";

/** Folder levels below the root the walk descends. `a/b/extensions/x` is 4. */
export const WORKSPACE_MAP_MAX_DEPTH = 5;
/** Folders the walk visits at most — a backstop for a huge open folder. */
const MAX_DIRS = 5_000;
/** Inside a package, folders that hold its code, never another package. */
const PACKAGE_INTERNAL_DIRS: ReadonlySet<string> = new Set(["src", "test", "tests", "__tests__", "__fixtures__", "fixtures", "e2e", "lib", "public", "assets"]);

export interface WorkspaceMapSnapshot {
  dirs: PackageDir[];
  /** Absolute path → `mtimeMs:size` for every folder walked and every file read. */
  stamps: Map<string, string>;
}

const stampOf = (st: { mtimeMs: number; size: number; isDirectory(): boolean }): string => (st.isDirectory() ? `${st.mtimeMs}` : `${st.mtimeMs}:${st.size}`);

async function statStamp(abs: string): Promise<string | undefined> {
  try {
    return stampOf(await fs.stat(abs));
  } catch {
    return undefined;
  }
}

const LOCKFILE_NAMES: readonly string[] = Object.keys(LOCKFILE_MANAGERS);
const TRACKED_FILES: ReadonlySet<string> = new Set(["package.json", PNPM_WORKSPACE_FILE, ...LOCKFILE_NAMES]);
const baseName = (p: string): string => p.slice(p.lastIndexOf("/") + 1);
const dirName = (p: string): string => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const absOf = (root: string, rel: string): string => (rel ? path.join(root, ...rel.split("/")) : root);

/** One folder's package facts, from the tracked file names the walk found in it. */
async function packageDirOf(root: string, rel: string, names: ReadonlySet<string>, stamps?: Map<string, string>): Promise<PackageDir | undefined> {
  const hasManifest = names.has("package.json");
  const lockfiles = LOCKFILE_NAMES.filter((l) => names.has(l));
  const pnpmWorkspace = names.has(PNPM_WORKSPACE_FILE);
  if (!hasManifest && lockfiles.length === 0 && !pnpmWorkspace) return undefined;
  const abs = absOf(root, rel);
  const tracked = [...(hasManifest ? ["package.json"] : []), ...lockfiles, ...(pnpmWorkspace ? [PNPM_WORKSPACE_FILE] : [])];
  const [pkg] = await Promise.all([
    hasManifest
      ? fs.readFile(path.join(abs, "package.json"), "utf8").catch(() => "").then(readPackageJson)
      : Promise.resolve({ scripts: [], declaresWorkspaces: false }),
    ...(stamps ? tracked : []).map(async (f) => {
      const s = await statStamp(path.join(abs, f));
      if (s) stamps?.set(path.join(abs, f), s);
    }),
  ]);
  return { path: rel, hasManifest, ...pkg, lockfiles, pnpmWorkspace };
}

function trackedByFolder(paths: Iterable<string>): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  for (const p of paths) {
    if (!TRACKED_FILES.has(baseName(p))) continue;
    const d = dirName(p);
    const set = names.get(d) ?? new Set<string>();
    set.add(baseName(p));
    names.set(d, set);
  }
  return names;
}

/** Walk `root` for its package folders, breadth-first, bounded by depth and folder count. */
export async function scanWorkspacePackages(root: string, maxDepth: number = WORKSPACE_MAP_MAX_DEPTH): Promise<WorkspaceMapSnapshot> {
  const stamps = new Map<string, string>();
  let found: { paths: string[]; dirs: string[] };
  try {
    found = await walkWorkspace(nodeWorkspaceFs(root), {
      start: "",
      unbounded: true,
      maxDepth,
      maxDirs: MAX_DIRS,
      dirFilter: (name) => !name.startsWith(".") && !isSkippedDirName(name),
      // A package's own source/test folders hold its code, never another package.
      filterEntries: (_dir, entries) => {
        const hasManifest = entries.some((e) => e.kind !== "dir" && baseName(e.path) === "package.json");
        return hasManifest ? entries.filter((e) => !(e.kind === "dir" && PACKAGE_INTERNAL_DIRS.has(baseName(e.path)))) : entries;
      },
      fileFilter: (rel) => TRACKED_FILES.has(baseName(rel)),
      onError: (dir, error) => hostLog(`[workspace-map] cannot list ${dir || "."}: ${error instanceof Error ? error.message : String(error)}`),
    });
  } catch (error) {
    hostLog(`[workspace-map] cannot walk ${root}: ${error instanceof Error ? error.message : String(error)}`);
    return { dirs: [], stamps };
  }
  const names = trackedByFolder(found.paths);
  // Breadth-first discovery order, the root first.
  const walked = ["", ...found.dirs];
  const [packageDirs] = await Promise.all([
    Promise.all(walked.map((rel) => (names.has(rel) ? packageDirOf(root, rel, names.get(rel)!, stamps) : Promise.resolve(undefined)))),
    ...walked.map(async (rel) => {
      const abs = absOf(root, rel);
      const s = await statStamp(abs);
      if (s) stamps.set(abs, s);
    }),
  ]);
  return { dirs: packageDirs.filter((d): d is PackageDir => d !== undefined), stamps };
}

/** True when nothing the walk saw has changed since. */
export async function snapshotIsFresh(snapshot: WorkspaceMapSnapshot): Promise<boolean> {
  const checks = await Promise.all([...snapshot.stamps].map(async ([abs, stamp]) => (await statStamp(abs)) === stamp));
  return checks.every(Boolean);
}

interface Cached {
  snapshot: WorkspaceMapSnapshot;
  text: string;
}

/** Build the chat map from the scan's existing listing. Only explicitly listed manifests are opened. */
export async function rememberWorkspaceMap(root: string, files: readonly { path: string }[]): Promise<void> {
  const names = trackedByFolder(files.map(file => file.path));
  const dirs: PackageDir[] = [];
  for (const [rel, tracked] of names) {
    const segments = rel ? rel.split("/") : [];
    if (segments.length > WORKSPACE_MAP_MAX_DEPTH || segments.some((name, i) =>
      name.startsWith(".") || isSkippedDirName(name) || (PACKAGE_INTERNAL_DIRS.has(name) && names.get(segments.slice(0, i).join("/"))?.has("package.json")))) continue;
    const dir = await packageDirOf(root, rel, tracked);
    if (dir) dirs.push(dir);
  }
  publishWorkspaceMap(root, renderWorkspaceMap(dirs));
}

const cache = new Map<string, Cached>();
const pending = new Map<string, Promise<string>>();

async function compute(root: string): Promise<string> {
  const hit = cache.get(root);
  if (hit && (await snapshotIsFresh(hit.snapshot))) return hit.text;
  const snapshot = await scanWorkspacePackages(root);
  const text = renderWorkspaceMap(snapshot.dirs);
  cache.set(root, { snapshot, text });
  return text;
}

/**
 * The rendered map for `root` ('' when it holds no package) — walked once, then served
 * from the cache until something it saw changes. One computation in flight per root:
 * a read while one runs shares it (a pack that gave up on it at its deadline still
 * leaves the result cached for the next run).
 */
export function workspaceMapFor(root: string, read?: "last-scan"): Promise<string> {
  if (!root) return Promise.resolve("");
  if (read === "last-scan") return Promise.resolve(lastScannedWorkspaceMap(root)?.text ?? "");
  const inFlight = pending.get(root);
  if (inFlight) return inFlight;
  const work = compute(root)
    .catch(() => "")
    .finally(() => {
      if (pending.get(root) === work) pending.delete(root);
    });
  pending.set(root, work);
  return work;
}

/** Forget `root` (every root when omitted) — for a host that watches manifests itself. */
export function invalidateWorkspaceMap(root?: string): void {
  if (root === undefined) cache.clear();
  else cache.delete(root);
}
