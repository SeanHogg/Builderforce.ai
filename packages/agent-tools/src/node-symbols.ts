/**
 * The on-disk DEFINITION INDEX — symbol name → file:line for a whole working tree —
 * backing capability `repo.symbols` on the surfaces that sit on a real filesystem (the
 * VS Code workspace and the on-prem Node runtime). Node-only, so it lives behind the
 * `./node-symbols` export condition; the package root stays builtin-free for the Worker.
 *
 * ── HOW IT STAYS CHEAP ───────────────────────────────────────────────────────
 * Parsing every source file on every query would be a tree walk wearing an index's
 * name. Instead each file's symbols are kept with the `mtime`+`size` they were parsed
 * at, so a refresh only STATS unchanged files and re-parses the changed ones:
 *   • the first query (or `refresh()`) builds it — and loads a persisted snapshot first,
 *     so a restart costs a stat walk, not a re-read of the repo;
 *   • `markDirty(path)` re-parses exactly that file on the next query (a host with a file
 *     watcher, or a provider that just wrote the file, calls it);
 *   • a full stat walk runs at most once per `fullRefreshMs` as the backstop for changes
 *     nobody reported (a `git checkout`, a codemod, another editor).
 * Concurrent callers share one in-flight refresh.
 */

import { promises as fs } from "node:fs";
import * as path from "node:path";
import type { RepoSymbolsCapability, SymbolFindResult, SymbolMatch } from "./capabilities.js";
import { isUnderScopeDir, normalizeScopeDir, isIndexedDirName, WORKSPACE_SKIP_DIRS } from "@builderforce/code/walk";
import { isPathInside, toPosixRel } from "./node-path.js";
import { gitIgnoredMatcher, gitIgnoredSubset } from "./node-git-ignore.js";
import { readSnapshotText, reportIndexFailure, writeSnapshotText, type IndexFailureSink } from "./node-index-layout.js";
import { extractSymbols, isSymbolIndexable, SYMBOL_KINDS, type CodeSymbol, type SymbolKind } from "@builderforce/code/parse";
import type { WatchPort } from "./watch-port.js";
import { createTimeBudgetedYield } from "./knowledge/timeBudgetedYield.js";

// The per-export remover (the `unused-export` fix) parses with the tree-sitter grammars (`@builderforce/code/parse/node`).
export { removeExportFromSource } from "./node-export-remover.js";

/** How a file's definitions are read. `id` is stamped on the snapshot: a snapshot built by
 *  a different extractor is re-parsed, never trusted. */
export interface SymbolExtractor {
  readonly id: string;
  extract(relPath: string, content: string): CodeSymbol[] | Promise<CodeSymbol[]>;
}

/** The dependency-free line-regex extractor (`symbols.ts`) — the default and the fallback. */
export const REGEX_SYMBOL_EXTRACTOR: SymbolExtractor = { id: "regex", extract: extractSymbols };

export interface SymbolIndexOptions {
  /** Directory names to skip instead of {@link WORKSPACE_SKIP_DIRS} (dot-directories other than `.github` are always skipped). */
  skipDirs?: ReadonlySet<string>;
  /** Files indexed before the index reports itself partial. */
  maxFiles?: number;
  /** Larger files are skipped — generated bundles and data dumps are not code maps. */
  maxFileBytes?: number;
  /** Where to persist the snapshot so a restart re-stats instead of re-reading (`symbolSnapshotLocation` in `node-index-layout.ts`). Written atomically into a gitignored directory. */
  cachePath?: string;
  /** Older places a snapshot lived: read once when `cachePath` is missing, deleted after the first save to `cachePath`. */
  legacyCachePaths?: readonly string[];
  /** Minimum gap between full stat walks. A host with a file watcher can set it high. */
  fullRefreshMs?: number;
  /** How definitions are read (default {@link REGEX_SYMBOL_EXTRACTOR}). */
  extractor?: SymbolExtractor;
  /** Receives a snapshot save failure (the index keeps working without it). Default: a process warning. */
  onFailure?: IndexFailureSink;
  /**
   * Gives the event loop a turn once a slice of work has used its time budget (the ONE `createTimeBudgetedYield`): awaited before
   * each file's parse and every {@link SNAPSHOT_CHUNK} entries of the snapshot's load and save, so a workspace of thousands of
   * files never holds the host's thread for a whole batch. Default: a fresh budgeted yield; a test passes a counting fake.
   */
  pause?: () => Promise<void>;
}

interface FileEntry {
  mtime: number;
  size: number;
  symbols: CodeSymbol[];
}

/** Persisted snapshot: `[relPath, mtime, size, [[name, kindIndex, line, exported01]…]]`. */
type SnapshotFile = [string, number, number, Array<[string, number, number, 0 | 1]>];
interface Snapshot {
  v: 1;
  /** The {@link SymbolExtractor.id} that parsed it; absent = the regex extractor. */
  extractor?: string;
  files: SnapshotFile[];
}

const PARSE_BATCH = 64;
/** Snapshot entries decoded or encoded between two looks at the time budget. */
export const SNAPSHOT_CHUNK = 256;

/** How a query ranks a name: lower is better, null is no match. */
function nameScore(name: string, query: string, queryLower: string): number | null {
  if (name === query) return 0;
  const lower = name.toLowerCase();
  if (lower === queryLower) return 1;
  if (lower.startsWith(queryLower)) return 2;
  if (lower.includes(queryLower)) return 3;
  return null;
}

/** One indexed file and its definitions, as the digest readers receive it. */
export interface IndexedFile {
  path: string;
  symbols: CodeSymbol[];
}

/**
 * The ONE scope selection over what an index holds: every entry whose repo-relative path is under `scope`
 * (`normalizeScopeDir`; an empty/root scope selects all), in the map's order. Pure — it never stats, walks or
 * parses, so `filesUnder` (fresh) and `indexedFilesUnder` (snapshot-only) differ only in how ready they make the map first.
 */
export function selectIndexedFilesUnder(files: ReadonlyMap<string, { symbols: CodeSymbol[] }>, scope?: string): IndexedFile[] {
  const dir = normalizeScopeDir(scope);
  const out: IndexedFile[] = [];
  for (const [rel, entry] of files) {
    if (!dir || isUnderScopeDir(rel, dir)) out.push({ path: rel, symbols: entry.symbols });
  }
  return out;
}

/** Declarations outrank members, members outrank headings, when names score the same. */
const KIND_RANK: Partial<Record<SymbolKind, number>> = { method: 1, heading: 2 };

/**
 * One index per working-tree root for the whole process. Providers are rebuilt per tool
 * call on some surfaces, and an index per provider would re-walk the repo every call —
 * the exact cost the index exists to remove.
 */
const sharedIndexes = new Map<string, WorkspaceSymbolIndex>();

/** The process-wide index for `root` (created on first use with `options`). */
export function sharedSymbolIndex(root: string, options: SymbolIndexOptions = {}): WorkspaceSymbolIndex {
  const key = path.resolve(root);
  let index = sharedIndexes.get(key);
  if (!index) {
    index = new WorkspaceSymbolIndex(key, options);
    sharedIndexes.set(key, index);
  }
  return index;
}

/** Tell every shared index containing `absPath` that the file changed (a watcher event). */
export function markSymbolFileChanged(absPath: string): void {
  for (const index of sharedIndexes.values()) index.markDirty(absPath);
}

export class WorkspaceSymbolIndex implements RepoSymbolsCapability {
  private readonly root: string;
  private readonly skipDirs: ReadonlySet<string>;
  private readonly maxFiles: number;
  private readonly maxFileBytes: number;
  private readonly cachePath?: string;
  private readonly legacyCachePaths: readonly string[];
  private readonly fullRefreshMs: number;
  private readonly extractor: SymbolExtractor;
  private readonly onFailure?: IndexFailureSink;
  private readonly pause: () => Promise<void>;
  private lastSaveFailure?: string;
  private files = new Map<string, FileEntry>();
  private readonly dirty = new Set<string>();
  private lastFullRefresh = 0;
  /** A root-level change arrived: the next query re-walks the whole tree. */
  private fullPending = false;
  private loadedSnapshot = false;
  private snapshotLoad?: Promise<void>;
  private partial = false;
  private inflight: Promise<void> | null = null;

  constructor(root: string, options: SymbolIndexOptions = {}) {
    this.root = path.resolve(root);
    this.skipDirs = options.skipDirs ?? WORKSPACE_SKIP_DIRS;
    this.maxFiles = options.maxFiles ?? 40_000;
    this.maxFileBytes = options.maxFileBytes ?? 1_000_000;
    this.cachePath = options.cachePath;
    this.legacyCachePaths = options.legacyCachePaths ?? [];
    this.fullRefreshMs = options.fullRefreshMs ?? 60_000;
    this.extractor = options.extractor ?? REGEX_SYMBOL_EXTRACTOR;
    this.onFailure = options.onFailure;
    this.pause = options.pause ?? createTimeBudgetedYield();
  }

  /** True when the walk would never visit `rel`: under a directory the shared index policy
   *  skips (`isIndexedDirName`; that covers this index's own `.builderforce/` files). A watcher reports everything. */
  private skipped(rel: string): boolean {
    const segments = rel.split("/");
    const dirs = isSymbolIndexable(rel) ? segments.slice(0, -1) : segments;
    return dirs.some((d) => !isIndexedDirName(d, this.skipDirs));
  }

  /** Mark every file `watch` reports under this root dirty; returns the unsubscribe. The one change feed (`WatchPort`). */
  follow(watch: WatchPort, onLost?: () => void): () => void {
    return watch.subscribe(this.root, (absPaths) => { for (const abs of absPaths) this.markDirty(abs); }, onLost);
  }

  /** Repo-relative POSIX path for an absolute or relative path, or null when outside. */
  private relative(p: string): string | null {
    const abs = path.resolve(this.root, p);
    if (abs === path.resolve(this.root) || !isPathInside(this.root, abs)) return null;
    return toPosixRel(this.root, abs);
  }

  /** Re-parse `p` (absolute or root-relative) on the next query. Cheap; safe to over-call. */
  markDirty(p: string): void {
    // The root itself: the feed cannot vouch for the tree, so the next query re-walks it all.
    if (path.resolve(this.root, p) === this.root) {
      this.fullPending = true;
      return;
    }
    const rel = this.relative(p);
    if (!rel || this.skipped(rel)) return;
    if (isSymbolIndexable(rel)) {
      this.dirty.add(rel);
      return;
    }
    // Not a source file — possibly a DIRECTORY that was deleted or renamed (a watcher
    // reports the folder, not each file in it). Re-check every indexed file beneath it.
    const prefix = `${rel}/`;
    for (const known of this.files.keys()) {
      if (known.startsWith(prefix)) this.dirty.add(known);
    }
  }

  /** Force a full stat walk now (e.g. after a workspace rescan). */
  refresh(): Promise<void> {
    return this.run(() => this.fullRefresh());
  }

  /** Every indexed file under `scope` with its symbols — for building workspace digests. */
  async filesUnder(scope?: string): Promise<IndexedFile[]> {
    await this.ensureFresh();
    return selectIndexedFilesUnder(this.files, scope);
  }

  /**
   * What the index ALREADY holds under `scope` (the persisted snapshot, plus whatever this process indexed): never a walk, a stat or a
   * parse. For surfaces that must not scan the workspace on their own (the Brain's grounding, a digest publish); a cold index gives `[]`.
   */
  async indexedFilesUnder(scope?: string): Promise<IndexedFile[]> {
    await this.ensureSnapshot();
    return selectIndexedFilesUnder(this.files, scope);
  }

  async find(query: string, opts: { scope?: string; kind?: SymbolKind; limit?: number; staleOk?: boolean } = {}): Promise<SymbolFindResult> {
    const q = query.trim();
    if (!q) return { ok: false, error: "query is required" };
    if (opts.staleOk && !this.loadedSnapshot) await this.ensureSnapshot();
    const refresh = this.ensureFresh();
    const staleIndex = opts.staleOk === true && this.inflight !== null && (this.lastFullRefresh > 0 || this.files.size > 0);
    try {
      if (staleIndex) void refresh.catch(() => undefined); // Retain the snapshot and retry on the next lookup.
      else await refresh;
    } catch (e) {
      return { ok: false, query: q, error: `symbol index unavailable: ${e instanceof Error ? e.message : String(e)}` };
    }
    const dir = normalizeScopeDir(opts.scope);
    const ql = q.toLowerCase();
    const limit = Math.max(1, opts.limit ?? 20);
    const scored: Array<{ match: SymbolMatch; score: number }> = [];
    for (const [rel, entry] of this.files) {
      if (dir && !isUnderScopeDir(rel, dir)) continue;
      for (const s of entry.symbols) {
        if (opts.kind && s.kind !== opts.kind) continue;
        const score = nameScore(s.name, q, ql);
        if (score == null) continue;
        scored.push({ match: { path: rel, line: s.line, kind: s.kind, name: s.name, exported: s.exported }, score });
      }
    }
    scored.sort((a, b) =>
      a.score - b.score
      || Number(b.match.exported) - Number(a.match.exported)
      || (KIND_RANK[a.match.kind] ?? 0) - (KIND_RANK[b.match.kind] ?? 0)
      || a.match.path.length - b.match.path.length
      || a.match.path.localeCompare(b.match.path)
      || a.match.line - b.match.line);
    return {
      ok: true,
      query: q,
      total: scored.length,
      truncated: scored.length > limit,
      matches: scored.slice(0, limit).map((s) => s.match),
      indexedFiles: this.files.size,
      ...(staleIndex ? { staleIndex: true } : {}),
      ...(this.partial ? { partialIndex: true } : {}),
    };
  }

  /** Bring the index up to date for a query: build, re-parse dirty files, or re-walk. */
  private ensureFresh(): Promise<void> {
    if (this.inflight) return this.inflight;
    if (this.fullPending || !this.loadedSnapshot || this.lastFullRefresh === 0 || Date.now() - this.lastFullRefresh > this.fullRefreshMs) {
      return this.run(() => this.fullRefresh());
    }
    if (this.dirty.size > 0) return this.run(() => this.refreshDirty());
    return Promise.resolve();
  }

  /** Coalesce: one refresh at a time; callers during it await the same promise. */
  private run(task: () => Promise<void>): Promise<void> {
    if (this.inflight) return this.inflight;
    this.inflight = task().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fullRefresh(): Promise<void> {
    this.fullPending = false;
    // Changes reported during this walk need another pass.
    this.dirty.clear();
    await this.ensureSnapshot();
    const { paths, truncated } = await this.walk();
    this.partial = truncated;
    const seen = new Set(paths);
    let changed = false;
    for (const rel of [...this.files.keys()]) {
      if (!seen.has(rel)) {
        this.files.delete(rel);
        changed = true;
      }
    }
    for (let i = 0; i < paths.length; i += PARSE_BATCH) {
      const results = await Promise.all(paths.slice(i, i + PARSE_BATCH).map((rel) => this.update(rel)));
      if (results.some(Boolean)) changed = true;
    }
    this.lastFullRefresh = Date.now();
    if (changed) this.queueSave();
  }

  private ensureSnapshot(): Promise<void> {
    return this.snapshotLoad ??= this.loadSnapshot().then(() => { this.loadedSnapshot = true; });
  }

  private async refreshDirty(): Promise<void> {
    const batch = [...this.dirty];
    this.dirty.clear();
    // A gitignored file never enters the snapshot — it may be committed (see node-git-ignore).
    const ignored = await gitIgnoredSubset(this.root, batch);
    const results = await Promise.all(batch.map((rel) => (ignored.has(rel) ? this.files.delete(rel) : this.update(rel))));
    if (results.some(Boolean)) this.queueSave();
  }

  /** Re-stat one file and re-parse it if it changed. Returns true when the index changed. */
  private async update(rel: string): Promise<boolean> {
    const abs = path.join(this.root, rel);
    const stat = await fs.stat(abs).catch(() => null);
    if (!stat || !stat.isFile() || stat.size > this.maxFileBytes) {
      return this.files.delete(rel);
    }
    const existing = this.files.get(rel);
    if (existing && existing.mtime === stat.mtimeMs && existing.size === stat.size) return false;
    const content = await fs.readFile(abs, "utf-8").catch(() => null);
    if (content == null) return this.files.delete(rel);
    // A parse is synchronous (tree-sitter): a batch of them is a block of the host's thread unless each one asks for a turn first.
    await this.pause();
    // An extractor that fails (a grammar that will not load, a parse that throws) costs
    // that file the better parse, never its symbols: the regex extractor reads it instead.
    const symbols = await Promise.resolve()
      .then(() => this.extractor.extract(rel, content))
      .catch(() => extractSymbols(rel, content));
    this.files.set(rel, { mtime: stat.mtimeMs, size: stat.size, symbols });
    return true;
  }

  /**
   * Breadth-first walk of indexable files (shallow files first, so a cap drops the deep tail).
   * Gitignored paths are skipped: the snapshot can be committed, and a file the repository
   * refuses to track must not reach it.
   */
  private async walk(): Promise<{ paths: string[]; truncated: boolean }> {
    const isIgnored = await gitIgnoredMatcher(this.root);
    const toRel = (abs: string) => path.relative(this.root, abs).split(path.sep).join("/");
    const out: string[] = [];
    const queue: string[] = [this.root];
    while (queue.length > 0) {
      const dir = queue.shift()!;
      let entries: import("node:fs").Dirent[];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!isIndexedDirName(entry.name, this.skipDirs) || isIgnored(toRel(abs))) continue;
          queue.push(abs);
        } else if (entry.isFile() && isSymbolIndexable(entry.name)) {
          const rel = toRel(abs);
          if (isIgnored(rel)) continue;
          if (out.length >= this.maxFiles) return { paths: out, truncated: true };
          out.push(rel);
        }
      }
    }
    return { paths: out, truncated: false };
  }

  private async loadSnapshot(): Promise<void> {
    if (!this.cachePath) return;
    try {
      const text = await readSnapshotText(this.cachePath, this.legacyCachePaths);
      if (text === undefined) return;
      const snap = JSON.parse(text) as Snapshot;
      if (snap?.v !== 1 || !Array.isArray(snap.files)) return;
      // Another extractor's symbols are not this one's: re-parse rather than serve them.
      if ((snap.extractor ?? REGEX_SYMBOL_EXTRACTOR.id) !== this.extractor.id) return;
      let decoded = 0;
      for (const [rel, mtime, size, symbols] of snap.files) {
        if (++decoded % SNAPSHOT_CHUNK === 0) await this.pause();
        if (typeof rel !== "string" || this.relative(rel) !== rel || this.skipped(rel) || !isSymbolIndexable(rel)) continue;
        this.files.set(rel, {
          mtime,
          size,
          symbols: symbols.map(([name, kind, line, exported]) => ({ name, kind: SYMBOL_KINDS[kind] ?? "function", line, exported: exported === 1 })),
        });
      }
    } catch {
      /* no snapshot yet, or unreadable — the walk rebuilds it */
    }
  }

  /** Snapshot writes in flight (fire-and-forget by design; tracked so a caller can wait them out). */
  private readonly pendingSaves = new Set<Promise<void>>();

  private queueSave(): void {
    const save = this.saveSnapshot().finally(() => this.pendingSaves.delete(save));
    this.pendingSaves.add(save);
  }

  /** Resolves once every snapshot write started so far has finished — before the folder is removed or the host shuts down. */
  async savesSettled(): Promise<void> {
    while (this.pendingSaves.size > 0) await Promise.all([...this.pendingSaves]);
  }

  private async saveSnapshot(): Promise<void> {
    if (!this.cachePath) return;
    const files: SnapshotFile[] = [];
    for (const [rel, entry] of this.files) {
      files.push([rel, entry.mtime, entry.size, entry.symbols.map((s) => [s.name, SYMBOL_KINDS.indexOf(s.kind), s.line, s.exported ? 1 : 0])]);
    }
    try {
      const snapshot: Snapshot = { v: 1, ...(this.extractor.id !== REGEX_SYMBOL_EXTRACTOR.id ? { extractor: this.extractor.id } : {}), files };
      await writeSnapshotText(this.cachePath, this.legacyCachePaths, JSON.stringify(snapshot));
    } catch (error) {
      // Non-fatal (an unwritable snapshot only costs a re-read on the next start) but never silent:
      // the path and reason are reported, once per distinct reason so a watcher burst does not flood.
      const reason = error instanceof Error ? error.message : String(error);
      if (reason === this.lastSaveFailure) return;
      this.lastSaveFailure = reason;
      reportIndexFailure("symbol index snapshot not saved", this.cachePath, error, this.onFailure);
    }
  }
}
