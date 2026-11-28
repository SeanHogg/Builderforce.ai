import { lstat, readFile, realpath } from "node:fs/promises";
import { extname } from "node:path";
import type { RepoReadCapability, SemanticSearchResult } from "../capabilities.js";
import { toPosixPath } from "@seanhogg/builderforce-code/walk";
import { gitIgnoredMatcher } from "../node-git-ignore.js";
import { resolveInsideRoot, resolveInsideRootReal, toPosixRel } from "../node-path.js";
import { treeSitterSymbolExtractor } from "@seanhogg/builderforce-code/parse/node";
import { nodeWatchPort } from "../node-watch-port.js";
import { isIndexStatePath, type WatchPort } from "../watch-port.js";
import { DEFAULT_REPO_MAP_LIMITS, isMapCandidate } from "@seanhogg/builderforce-code/graph";
import {
  createKnowledgeIndex,
  loadKnowledgeIndex,
  sha256Hex,
  type EmbedderPort,
  type IndexDoc,
} from "@seanhogg/builderforce-memory/knowledge";
import { codeChunks, type CodeChunk } from "@seanhogg/builderforce-code/chunk";
import { codeIndexStorage, type CodeFileRecord, type StoredCodeIndex } from "./storage.js";
import { codeIndexPath } from "../node-index-layout.js";

export type { EmbedderPort } from "@seanhogg/builderforce-memory/knowledge";
export { workspaceCodeEmbedder } from "./embedder.js";
export { cachedBgeSnapshot, loadBgeCodeEmbedder, type LoadBgePipeline } from "./bgeEmbedder.js";

interface SearchInput {
  root: string;
  files: Pick<RepoReadCapability, "listFiles">;
  corpus?: "notes";
  query: string;
  scope?: string;
  extension?: string;
  limit: number;
  rebuild?: boolean;
  lexicalOnly?: boolean;
  wasmDir?: string;
  embedder?: EmbedderPort;
  waitForIndexMs?: number;
  /** The root's change feed; default {@link nodeWatchPort}. A host with its own watcher passes it so no second one is opened. */
  watch?: WatchPort;
  /** The root id the host's knowledge index uses; names the index file (`node-index-layout.ts`). Default: the layout's local id. */
  rootId?: string;
}

const MAX_SNIPPET_CHARS = 4_000;
const MAX_WARM_ROOTS = 4;
const WATCH_REFRESH_MS = 60_000;
const limits = DEFAULT_REPO_MAP_LIMITS;
const workspaceBudget = { ...limits, maxChunks: 20_000 };
export const codeIndexBenchmarkBudget = { ...limits, maxFiles: 25_000, maxTotalBytes: 192 * 1024 ** 2, maxChunks: 200_000 };
const parsers = new Map<string | undefined, ReturnType<typeof treeSitterSymbolExtractor>>();
const pending = new Map<string, Promise<CodeSnapshot | undefined | null>>();
const warm = new Map<string, WarmCodeSnapshot>();

interface CodeSnapshot {
  snapshot: StoredCodeIndex;
  active?: ReturnType<typeof loadKnowledgeIndex>;
}

interface WarmCodeSnapshot extends CodeSnapshot {
  unsubscribe: () => void;
  deadline: number;
  binding: string;
}

const chunkId = (record: CodeFileRecord, chunk: CodeChunk): string =>
  JSON.stringify([record.path, record.hash, chunk.startLine, chunk.endLine, chunk.symbol ?? ""]);
const snippetOf = (lines: readonly string[], chunk: CodeChunk): string =>
  lines.slice(chunk.startLine - 1, chunk.endLine).join("\n");
const embedderId = (embedder: EmbedderPort | undefined): string =>
  embedder ? JSON.stringify([embedder.fingerprint, embedder.dims]) : "";
const sharedIndexKey = (root: string, rootId: string | undefined, corpus: "code" | "notes"): string =>
  JSON.stringify([root, rootId ?? null, corpus]);
const candidate = (input: Pick<SearchInput, "corpus">, path: string, size: number): boolean =>
  input.corpus === "notes" ? path.endsWith(".md") && size <= limits.maxFileBytes : isMapCandidate(path, size);

function parser(wasmDir: string | undefined) {
  let current = parsers.get(wasmDir);
  if (!current) {
    current = treeSitterSymbolExtractor({ ...(wasmDir ? { wasmDir } : {}) });
    parsers.set(wasmDir, current);
  }
  return current;
}

async function sourceFile(input: Pick<SearchInput, "corpus">, root: string, path: string) {
  // The caller has already canonicalized the root. Comparing the target's real
  // relative path to the listed path rejects symlinks without re-resolving the root.
  const resolved = resolveInsideRoot(root, path);
  if (!resolved) return undefined;
  const realPath = toPosixRel(root, await realpath(resolved));
  const matches = input.corpus === "notes" && process.platform === "win32"
    ? realPath.toLowerCase() === path.toLowerCase()
    : realPath === path;
  if (!matches) return undefined;
  const stats = await lstat(resolved);
  if (!stats.isFile() || !candidate(input, path, stats.size)) return undefined;
  return {
    size: stats.size,
    stamp: JSON.stringify([stats.size, stats.mtimeMs, stats.ctimeMs, stats.ino]),
    async text() {
      const bytes = await readFile(resolved);
      if (bytes.length > limits.maxFileBytes || bytes.includes(0)) return undefined;
      return bytes.toString("utf-8");
    },
  };
}

function chunkDocs(record: CodeFileRecord, lines: readonly string[]): IndexDoc[] {
  return record.chunks.map((chunk) => ({
    id: chunkId(record, chunk),
    text: `${record.path}\n${chunk.symbol ?? ""}\n${snippetOf(lines, chunk)}`,
    keys: [record.path, record.path.split("/").at(-1)!, ...(chunk.symbol ? [chunk.symbol] : [])],
  }));
}

function load(snapshot: StoredCodeIndex | undefined, embedder: EmbedderPort | undefined) {
  if (!snapshot) return undefined;
  try {
    const index = loadKnowledgeIndex(snapshot.index, embedder);
    return snapshot.records.every((record) => record.chunks.every((chunk) => index.has(chunkId(record, chunk))))
      ? index
      : undefined;
  } catch {
    return undefined;
  }
}

async function refresh(input: Omit<SearchInput, "query" | "limit">, root: string, old?: StoredCodeIndex, budget = workspaceBudget) {
  const fingerprint = embedderId(input.embedder);
  const stored = load(old, undefined);
  const index = stored ?? createKnowledgeIndex();
  const before = new Map((stored ? old!.records : []).map((record) => [record.path, record]));

  const lexicalScope = input.scope ? await resolveInsideRootReal(root, input.scope, { mustExist: true }) : undefined;
  if (input.scope && !lexicalScope) throw new Error("Search path is unavailable in the workspace");
  const scope = lexicalScope ? await realpath(lexicalScope) : undefined;
  const selected = scope ? toPosixRel(root, scope) : undefined;
  const fileScope = scope ? (await lstat(scope)).isFile() : false;
  const listing = fileScope
    ? { ok: true, paths: [selected!] }
    : await input.files.listFiles(selected, "**/*", { unbounded: true });
  if (!listing.ok) throw new Error("Workspace files could not be listed");

  // Notes come from an explicitly scoped manifest, including the runtime's gitignored memory directory.
  const ignored = input.corpus === "notes" ? () => false : await gitIgnoredMatcher(root);
  const extension = input.extension?.replace(/^\./, "").toLowerCase();
  const paths = [...new Set((listing.paths ?? []).map(toPosixPath))]
    .filter((path) => (!selected || path === selected || path.startsWith(`${selected}/`))
      && (!extension || extname(path).slice(1).toLowerCase() === extension)
      && candidate(input, path, 0) && !ignored(path)).sort();
  const records: CodeFileRecord[] = [];
  const newDocs: IndexDoc[] = [];
  let bytes = 0;
  let chunkCount = 0;
  let partial = "truncated" in listing && listing.truncated === true || paths.length > budget.maxFiles;
  let changed = !stored;
  for (const path of paths.slice(0, budget.maxFiles)) {
    const source = await sourceFile(input, root, path).catch(() => undefined);
    if (!source) { partial = true; continue; }
    if (bytes + source.size > budget.maxTotalBytes) { partial = true; break; }
    bytes += source.size;
    const previous = before.get(path);
    let record = previous;
    let lines: string[] | undefined;
    if (!record || record.stamp !== source.stamp) {
      const content = await source.text().catch(() => undefined);
      if (content === undefined) { partial = true; continue; }
      const hash = sha256Hex(content);
      if (previous?.hash === hash) {
        record = { ...previous, stamp: source.stamp };
      } else {
        lines = content.split(/\r?\n/);
        const chunks = input.corpus === "notes"
          ? codeChunks(lines, []).map((chunk) => ({ ...chunk, kind: "markdown" }))
          : codeChunks(lines, await parser(input.wasmDir).extractSpans(path, content));
        record = { path, stamp: source.stamp, hash, chunks };
      }
    }
    if (chunkCount + record.chunks.length > budget.maxChunks) { partial = true; break; }
    chunkCount += record.chunks.length;
    if (lines) {
      if (previous) index.remove(previous.chunks.map((chunk) => chunkId(previous, chunk)));
      newDocs.push(...chunkDocs(record, lines));
    }
    changed ||= record !== previous;
    before.delete(path);
    records.push(record);
  }
  for (const record of before.values()) index.remove(record.chunks.map((chunk) => chunkId(record, chunk)));
  changed ||= before.size > 0;
  // Upsert lexically first. A cold/unreachable embedding provider never prevents
  // a usable lexical snapshot from being written.
  await index.upsert(newDocs);
  let active = index;
  let bound = changed ? "" : (old?.fingerprint ?? "");
  if (input.embedder && (changed || fingerprint !== bound)) {
    try {
      const dense = loadKnowledgeIndex(index.serialize(), input.embedder);
      await dense.compact();
      active = dense;
      bound = fingerprint;
      changed = true;
    } catch {
      active = loadKnowledgeIndex(index.serialize());
    }
  }
  const snapshot = changed || partial !== old?.partial
    ? { records, fingerprint: bound, index: active.serialize(), partial }
    : old!;
  return { snapshot, active };
}

async function sharedSnapshot(input: SearchInput, root: string) {
  const storage = await codeIndexStorage(root, input.rootId, undefined, input.corpus).catch(() => undefined);
  if (!storage) return undefined;
  const lock = await storage.lock();
  if (!lock) {
    const previous = await storage.read();
    return previous ? { snapshot: { ...previous, partial: true }, fresh: false } : null;
  }
  try {
    const previous = await storage.read();
    const { snapshot } = await refresh(input, root, input.rebuild ? undefined : previous);
    const stillOwner = () => lock.isFresh?.() ?? true;
    if (snapshot !== previous) await storage.write(snapshot, stillOwner);
    return { snapshot, fresh: stillOwner() };
  } finally {
    await lock.release();
  }
}

function evictWarm(root: string) {
  warm.get(root)?.unsubscribe();
  warm.delete(root);
}

async function readSharedIndex(input: SearchInput, root: string): Promise<CodeSnapshot | undefined | null> {
  const cacheKey = sharedIndexKey(root, input.rootId, input.corpus ?? "code");
  const existing = warm.get(cacheKey);
  const binding = embedderId(input.embedder);
  if (!input.rebuild && existing && existing.deadline > Date.now() && existing.binding === binding) {
    warm.delete(cacheKey);
    warm.set(cacheKey, existing);
    return existing;
  }
  if (existing) evictWarm(cacheKey);
  const building = pending.get(cacheKey);
  if (building) return building.then((result) => result && { snapshot: result.snapshot });

  let invalidated = false;
  let unsubscribe: (() => void) | undefined;
  const invalidate = () => {
    invalidated = true;
    if (warm.get(cacheKey)?.unsubscribe === unsubscribe) evictWarm(cacheKey);
  };
  try {
    const workspaceNotes = input.corpus === "notes";
    unsubscribe = (input.watch ?? nodeWatchPort()).subscribe(root, (paths) => {
      // The root index and its lock are generated under a directory the scanner skips.
      if (paths.some((path) => !isIndexStatePath(root, path, workspaceNotes))) invalidate();
    }, undefined, { workspaceNotes });
  } catch {
    // Filesystems without recursive watch can still use the shared on-disk snapshot.
  }

  const build = (async () => {
    try {
      const result = await sharedSnapshot(input, root);
      if (!result) return result;
      const { snapshot } = result;
      const active = load(snapshot, snapshot.fingerprint === binding ? input.embedder : undefined);
      if (unsubscribe && result.fresh && active && !invalidated) {
        warm.set(cacheKey, { snapshot, active, unsubscribe, binding, deadline: Date.now() + WATCH_REFRESH_MS });
        if (warm.size > MAX_WARM_ROOTS) evictWarm(warm.keys().next().value!);
      }
      return { snapshot, ...(active ? { active } : {}) };
    } finally {
      pending.delete(cacheKey);
      if (unsubscribe && warm.get(cacheKey)?.unsubscribe !== unsubscribe) unsubscribe();
    }
  })();
  pending.set(cacheKey, build);
  return build;
}

async function sharedIndexForQuery(input: SearchInput, root: string) {
  const build = readSharedIndex(input, root);
  if (input.waitForIndexMs === undefined) return build;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, input.waitForIndexMs, null);
  });
  try {
    return await Promise.race([build, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Both Node hosts read the same root snapshot, with one writer across processes. */
export async function searchWorkspaceCodeIndex(input: SearchInput): Promise<SemanticSearchResult & { indexedFiles?: number; indexedChunks?: number }> {
  if (input.query.length > 10_000) throw new Error("The workspace search query exceeds 10000 characters");
  const root = await realpath(input.root);
  let stored = !input.scope && !input.extension ? await sharedIndexForQuery(input, root) : undefined;
  if (stored === null && input.corpus === "notes") {
    // A refresh that misses the interactive deadline can still serve an existing
    // snapshot. searchSnapshot checks the current source hash before showing text.
    const snapshot = await codeIndexStorage(root, input.rootId, undefined, "notes")
      .then((storage) => storage.read()).catch(() => undefined);
    if (snapshot) stored = { snapshot };
  }
  if (stored === null) return { ok: true, query: input.query, results: [], total: 0, indexing: true };
  // A scoped search builds its candidate set from the scope before ranking, so
  // global matches cannot crowd out an in-scope hit. It never replaces the root snapshot.
  return searchSnapshot(input, root, stored ?? await refresh(input, root));
}

export interface WorkspaceMarkdownIndexInput {
  root: string;
  listNotes(): Promise<string[]>;
  query: string;
  limit: number;
  rebuild?: boolean;
  waitForIndexMs?: number;
  /** A distinct root identity for a host-granted supplemental notes corpus. */
  rootId?: string;
}

/** Workspace notes share the code-index refresh, atomic snapshot and search engine, with an explicit corpus. */
export function searchWorkspaceMarkdownIndex(input: WorkspaceMarkdownIndexInput) {
  return searchWorkspaceCodeIndex({
    root: input.root,
    files: { listFiles: async () => ({ ok: true, paths: await input.listNotes() }) },
    corpus: "notes",
    query: input.query,
    limit: input.limit,
    rebuild: input.rebuild,
    waitForIndexMs: input.waitForIndexMs,
    rootId: input.rootId,
    lexicalOnly: true,
  });
}

export async function workspaceMarkdownIndexStatus(workspace: string, rootId?: string) {
  const root = await realpath(workspace);
  const snapshot = await (await codeIndexStorage(root, rootId, undefined, "notes")).read();
  return {
    path: codeIndexPath(root, rootId, "notes"),
    files: snapshot?.records.length ?? 0,
    chunks: snapshot?.records.reduce((sum, row) => sum + row.chunks.length, 0) ?? 0,
    dirty: !snapshot || snapshot.partial,
  };
}

/** Release this corpus's subscription while leaving the workspace index on disk. */
export async function releaseWorkspaceMarkdownIndex(workspace: string, rootId?: string): Promise<void> {
  const root = await realpath(workspace).catch(() => undefined);
  if (!root) return;
  const key = sharedIndexKey(root, rootId, "notes");
  await pending.get(key)?.catch(() => undefined);
  evictWarm(key);
}

/** Build a larger in-memory snapshot for matched-corpus comparisons. Never use the shared workspace cache. */
export async function benchmarkWorkspaceCodeIndex(input: Omit<SearchInput, "query" | "limit">) {
  const root = await realpath(input.root);
  const prepared = await refresh(input, root, undefined, codeIndexBenchmarkBudget);
  return {
    paths: prepared.snapshot.records.map((record) => record.path),
    chunks: prepared.snapshot.records.reduce((sum, record) => sum + record.chunks.length, 0),
    partial: prepared.snapshot.partial,
    search(query: string, limit: number) {
      return searchSnapshot({ ...input, query, limit }, root, prepared);
    },
  };
}

async function searchSnapshot(
  input: SearchInput, root: string, { snapshot, active: prepared }: CodeSnapshot,
): Promise<SemanticSearchResult & { indexedFiles?: number; indexedChunks?: number }> {
  const active = prepared ?? load(snapshot, snapshot.fingerprint === embedderId(input.embedder) ? input.embedder : undefined);
  if (!active) throw new Error("The workspace code index could not be read");
  const hits = await active.search(input.query, {
    k: input.limit,
    ...(input.lexicalOnly ? { tiers: ["exact", "lexical"] } : {}),
  }).catch(() =>
    active.search(input.query, { k: input.limit, tiers: ["exact", "lexical"] }),
  );
  const rows = new Map(snapshot.records.flatMap((record) =>
    record.chunks.map((chunk) => [chunkId(record, chunk), { record, chunk }] as const),
  ));
  const content = new Map<string, string[] | undefined>();
  const results = [];
  for (const hit of hits) {
    const row = rows.get(hit.id);
    if (!row) continue;
    const { record, chunk } = row;
    if (!content.has(record.path)) {
      const source = await sourceFile(input, root, record.path).catch(() => undefined);
      const text = await source?.text().catch(() => undefined);
      content.set(record.path, text !== undefined && sha256Hex(text) === record.hash ? text.split(/\r?\n/) : undefined);
    }
    const lines = content.get(record.path);
    if (lines) results.push({
      path: record.path,
      ...chunk,
      snippet: snippetOf(lines, chunk).slice(0, MAX_SNIPPET_CHARS),
      score: hit.score,
      source: hit.tier === "dense" ? "embedding" as const : "keyword" as const,
    });
  }
  return { ok: true, query: input.query, results, total: results.length, indexedFiles: snapshot.records.length,
    ...(input.corpus === "notes" ? { indexedChunks: snapshot.records.reduce((sum, row) => sum + row.chunks.length, 0) } : {}),
    partial: snapshot.partial || results.length !== hits.length };
}
