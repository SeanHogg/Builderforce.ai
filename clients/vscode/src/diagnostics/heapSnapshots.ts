/**
 * Heap snapshots of the extension host (AE-G077). Electron refuses an external inspector on the host, so the host takes its own:
 *
 *   - on the way down: `v8.setHeapSnapshotNearHeapLimit(1)` writes ONE snapshot just before V8 gives up. Node chooses where: the
 *     `--diagnostic-dir` it was started with, else the process's working directory; it cannot be pointed elsewhere from inside
 *     the process (a `chdir` would move every relative path the host uses). So {@link nodeSnapshotFolder} names the folder Node
 *     really uses and {@link newestSnapshot} looks in it AND in the extension's own `heap/` folder;
 *   - on demand: {@link writeSnapshot} (`builderforce.diagnostics.writeHeapSnapshot`) writes into the `heap/` folder.
 *
 * No `vscode` here: the node and fs APIs are parameters, so it is tested without the editor.
 */

import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import * as v8 from "node:v8";

/** The extension's own snapshot folder (under global storage). */
export const heapFolder = (storageDir: string): string => join(storageDir, "heap");

const DIAGNOSTIC_DIR = /--diagnostic-dir[= ]\s*("[^"]+"|'[^']+'|\S+)/;

/** The folder Node writes a near-limit snapshot to: `--diagnostic-dir` (argv or NODE_OPTIONS), else the working directory. */
export function nodeSnapshotFolder(proc: { cwd(): string; env: NodeJS.ProcessEnv; execArgv: readonly string[] } = process): string {
  const fromArgv = proc.execArgv.findIndex((a) => a === "--diagnostic-dir");
  const inline = proc.execArgv.find((a) => a.startsWith("--diagnostic-dir="))?.slice("--diagnostic-dir=".length);
  const fromOptions = DIAGNOSTIC_DIR.exec(proc.env.NODE_OPTIONS ?? "")?.[1]?.replace(/^["']|["']$/g, "");
  const dir = inline ?? (fromArgv >= 0 ? proc.execArgv[fromArgv + 1] : undefined) ?? fromOptions;
  return dir ? resolve(proc.cwd(), dir) : proc.cwd();
}

/** Every folder a snapshot may be in: the extension's own, then the one Node uses. */
export const snapshotFolders = (storageDir: string, proc?: Parameters<typeof nodeSnapshotFolder>[0]): string[] =>
  [...new Set([heapFolder(storageDir), nodeSnapshotFolder(proc)])];

/** Asks V8 for a snapshot just before it runs out of heap. False when this runtime cannot. */
export function installNearLimitSnapshot(api: Pick<typeof v8, "setHeapSnapshotNearHeapLimit"> = v8): boolean {
  try {
    api.setHeapSnapshotNearHeapLimit(1);
    return true;
  } catch {
    return false;
  }
}

/** Snapshot files kept in the extension's own `heap/` folder: each is about as large as the heap it captured (hundreds of MB). */
export const SNAPSHOTS_KEPT = 3;

/** File-name prefix of an on-demand snapshot, and of the one written automatically when the heap gate refuses. */
export const SNAPSHOT_PREFIX = "host-";
export const AUTO_SNAPSHOT_PREFIX = "auto-";

/**
 * Deletes the oldest `.heapsnapshot` files of `folder` past the newest `keep` (by modified time). A file that cannot be removed
 * is reported through `onError` and the rest are still tried; a folder that cannot be read is reported the same way.
 *
 * Only the extension's own `heap/` folder is pruned. The near-limit snapshot V8 writes on the way down (see the header) lands
 * where Node puts it, outside this folder, so it is never pruned here, and it is itself best-effort: serialising a heap that is
 * about to run out of memory can take long and may fail or take the process down before the file is complete.
 */
export async function pruneSnapshots(folder: string, keep: number, onError: (error: unknown) => void, prefix = "", extension = ".heapsnapshot"): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(folder);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") onError(error);
    return [];
  }
  const dated: Array<{ path: string; at: number }> = [];
  for (const name of names) {
    if (!name.endsWith(extension) || !name.startsWith(prefix)) continue;
    const path = join(folder, name);
    try { dated.push({ path, at: (await stat(path)).mtimeMs }); } catch (error) { onError(error); }
  }
  const stale = dated.sort((a, b) => b.at - a.at || (a.path < b.path ? 1 : -1)).slice(keep);
  const removed: string[] = [];
  for (const { path } of stale) {
    try { await rm(path, { force: true }); removed.push(path); } catch (error) { onError(error); }
  }
  return removed;
}

/**
 * Writes a snapshot into `folder` and prunes the folder to the newest {@link SNAPSHOTS_KEPT}; returns the new path. Blocks the host
 * while V8 serialises (a person asked for it).
 */
export async function writeSnapshot(
  folder: string, now: () => Date = () => new Date(), api: Pick<typeof v8, "writeHeapSnapshot"> = v8, onPruneError: (error: unknown) => void = () => undefined,
  prefix: string = SNAPSHOT_PREFIX,
): Promise<string> {
  await mkdir(folder, { recursive: true });
  const stamp = now().toISOString().replace(/[:.]/g, "-");
  const path = api.writeHeapSnapshot(join(folder, `${prefix}${stamp}.heapsnapshot`));
  // Only this prefix is pruned, so automatic snapshots never evict manual ones (and the reverse).
  await pruneSnapshots(folder, SNAPSHOTS_KEPT, onPruneError, prefix);
  return path;
}

/** The newest `.heapsnapshot` in any of `folders` (by modified time); undefined when there is none. */
export async function newestSnapshot(folders: readonly string[]): Promise<string | undefined> {
  let best: { path: string; at: number } | undefined;
  for (const folder of folders) {
    const names = await readdir(folder).catch(() => [] as string[]);
    for (const name of names) {
      if (!name.endsWith(".heapsnapshot")) continue;
      const path = join(folder, name);
      const at = await stat(path).then((s) => s.mtimeMs, () => undefined);
      if (at !== undefined && (!best || at > best.at)) best = { path, at };
    }
  }
  return best?.path;
}
