/**
 * The editor's `DirectorySource` (PRD 38 §4.7, VS Code row): a workspace folder, or any
 * folder inside one, as memory's review reads it — the ONE filesystem walker
 * (`@builderforce/agent-tools/knowledge` `createFsDirectorySource`: SHA-256 per file,
 * skipped by the stat manifest when unchanged; `.builderforce/` state never listed) over `vscode.workspace.fs`
 * (`knowledgeFs.ts`), skipping the ONE list every host's review skips (`WORKSPACE_SKIP_DIRS` from `@builderforce/agent-tools/skip-dirs`).
 *
 * This host hashes natively (`node:crypto`, the same lowercase-hex SHA-256) and never reads a
 * file the plan skips as too large (it needs the size only).
 */

import { createFsDirectorySource, MAX_LISTED_FILES, yieldToEventLoop, type FsDirectorySource, type FsDirectorySourceOptions, type KnowledgeFs } from "@builderforce/agent-tools/knowledge";
import { withFsDocumentText } from "@builderforce/agent-tools/documents";
import { CONTENT_HASH_RULE, DEFAULT_MAX_FILE_BYTES, type HashCache } from "@seanhogg/builderforce-memory/knowledge";
import { EDITOR_WORKSPACE_SKIP_DIRS } from "../workspace/hostSkipDirs";
import { nestedFolderMatcher, nestedFolderRels, pathKey, type WorkspaceFolderRef } from "./knowledgeRoots";
import { nodeContentHash } from "./nodeSha256";

export type { KnowledgeFs };

export interface DirectorySourceOptions extends Pick<FsDirectorySourceOptions, "gitHints" | "gitBlobId" | "onHashCacheError" | "skipHashAbove" | "maxListed"> {
  fs: KnowledgeFs;
  /** Absolute path of the folder reviewed. */
  rootPath: string;
  rootId: string;
  title: string;
  /** The folder store's stat manifest (`NodeKnowledgeStore.hashCache`), so a re-plan survives a restart; default in memory. */
  hashCache?: HashCache;
  /**
   * Files listed before the walk yields a macrotask to the extension host's event loop. A plan walk
   * hashes in this thread (batches through the workspace fs), and without a yield a large repo's
   * count would starve the UI until it finished. Default {@link EVENT_LOOP_YIELD_EVERY}; 0 disables.
   */
  yieldEvery?: number;
  /** The macrotask the walk awaits to yield the event loop; a test passes a fake to walk synchronously. */
  yieldDelay?: () => Promise<void>;
  /** The open workspace folders: those nested inside `rootPath` are another root's tree, never walked from this one (`nestedFolderRels`). */
  workspaceFolders?: () => readonly WorkspaceFolderRef[];
}

/** Files listed between event-loop yields on the extension host (a UI thread must keep ticking). */
export const EVENT_LOOP_YIELD_EVERY = 250;

/** The yield's event-loop hand-off: a macrotask, so pending UI work (and timers) run before the walk continues. */
export const eventLoopYield: () => Promise<void> = yieldToEventLoop;

/**
 * Wraps a source's `list()` so the walk hands the event loop a macrotask every `every` files. Every
 * other member (read, watch, the skipped/git folders) passes through untouched. Pure decoration, so
 * a test walks a source synchronously by passing `yieldEvery: 0`.
 */
export function withEventLoopYield<T extends FsDirectorySource>(source: T, every: number = EVENT_LOOP_YIELD_EVERY, yieldDelay: () => Promise<void> = eventLoopYield): T {
  if (every <= 0) return source;
  return {
    ...source,
    async *list() {
      let listed = 0;
      for await (const file of source.list()) {
        yield file;
        if (++listed % every === 0) await yieldDelay();
      }
    },
  } as T;
}

/**
 * A root that does not walk the open workspace folders nested inside it (each is indexed by its own root): `fs` hides those
 * directories, and the source reports them in `skippedFolders()` (reason `nested-checkout`, the existing rule for "another root's tree").
 * The set is re-read at the start of every walk (the walk's first read is the root itself), so a folder added later is honoured.
 */
function withoutNestedFolders(fs: KnowledgeFs, rootPath: string, folders: () => readonly WorkspaceFolderRef[]): { fs: KnowledgeFs; skipped: () => string[] } {
  const rootKey = pathKey(rootPath);
  let rels: string[] = [];
  let keys = new Set<string>();
  return {
    skipped: () => rels,
    fs: {
      ...fs,
      async readDirectory(dir) {
        if (pathKey(dir) === rootKey) {
          rels = nestedFolderRels(rootPath, folders());
          keys = new Set(rels.map((rel) => pathKey(`${rootPath}/${rel}`)));
        }
        const entries = await fs.readDirectory(dir);
        return keys.size === 0 ? entries : entries.filter(([name, kind]) => !(kind === "dir" && keys.has(pathKey(`${dir}/${name}`))));
      },
      // The same rule on the watch: an edit under a nested folder is that folder's own root's, never this root's.
      ...(fs.watch ? {
        watch: (base: string, cb: (paths: string[]) => void) => fs.watch!(base, (paths) => {
          const nestedHere = nestedFolderMatcher(rootPath, folders()); // once per batch, not per path
          const kept = paths.filter((p) => !nestedHere(p));
          if (kept.length > 0) cb(kept);
        }),
      } : {}),
    },
  };
}

let walksStarted = 0;

/**
 * How many workspace listings (plan / scan walks through the editor's ONE directory source) have STARTED in this process. Nothing walks
 * on its own, so this stays 0 from activation until the person starts a scan; the perf gate and the regression tests read it.
 */
export const directoryWalksStarted = (): number => walksStarted;

/** Counts each `list()` the source starts (every plan and scan walk), leaving every other member untouched. */
function countingWalks<T extends FsDirectorySource>(source: T): T {
  return {
    ...source,
    async *list() {
      walksStarted += 1;
      yield* source.list();
    },
  };
}

export function createDirectorySource(opts: DirectorySourceOptions): FsDirectorySource {
  const { yieldEvery, yieldDelay, workspaceFolders, ...rest } = opts;
  const nested = workspaceFolders ? withoutNestedFolders(rest.fs, rest.rootPath, workspaceFolders) : undefined;
  const fs = nested ? nested.fs : rest.fs;
  const walked = countingWalks(withEventLoopYield(
    // The hash and its rule go together: the stat manifest never reuses a hash made under another rule.
    // pdf/office files are read as the text of their content (the listing hash stays over the bytes).
    withFsDocumentText(
      createFsDirectorySource({ ...rest, fs, maxListed: rest.maxListed ?? MAX_LISTED_FILES, skipDirs: EDITOR_WORKSPACE_SKIP_DIRS, hash: nodeContentHash, hashRule: CONTENT_HASH_RULE, skipHashAbove: rest.skipHashAbove ?? DEFAULT_MAX_FILE_BYTES }),
      fs, rest.rootPath,
    ),
    yieldEvery ?? EVENT_LOOP_YIELD_EVERY,
    yieldDelay ?? eventLoopYield,
  ));
  if (!nested) return walked;
  return { ...walked, skippedFolders: () => [...walked.skippedFolders(), ...nested.skipped().map((path) => ({ path, reason: "nested-checkout" as const }))] };
}
