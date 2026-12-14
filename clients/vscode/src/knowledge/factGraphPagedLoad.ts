/**
 * A fact store's PAGED load (AE-G077 Phase 4) — the same result as memory's `loadFactGraph(port, { verify: "manifest" })`
 * (a restored graph and the version it was read at), without ever holding every object's JSON at once.
 *
 * `loadFactGraph` reads every `fact_object` row's JSON into one map (97 MB on a 26k-file root, about 190 MB parsed) and only
 * then parses it. Here the manifest is walked in sorted pages of {@link RESTORE_PAGE_ROWS} paths: each page's objects are read,
 * parsed and checked, handed to `onPage` (the index takes what it needs from the page), and the page's JSON is dropped before
 * the next page is read. The graph itself keeps ONE copy of each parsed object. The corruption errors and the
 * retry-on-a-concurrent-write rule are memory's (`fact_store_object_missing`, `…_object_corrupt`, `…_manifest_corrupt`,
 * `…_derived_corrupt`, `fact_store_generation_conflict:load`).
 */

import { yieldToEventLoop } from "@builderforce/agent-tools/knowledge";
import {
  FACT_STORE_LOAD_ATTEMPTS, derivedRowKey, factKindHashes, readFileFacts,
  type DerivedRow, type FactGraph, type FactManifestEntry, type FactStorePort, type FactStoreVersion, type FileFacts, type StoredFactGraph,
} from "@seanhogg/builderforce-memory/knowledge";

/** How many manifest paths one restore page reads. */
export const RESTORE_PAGE_ROWS = 2000;

/** One restored file: its manifest entry and its (resolved, as stored) facts. */
export interface RestoredFile {
  path: string;
  entry: FactManifestEntry;
  facts: FileFacts;
}

export interface PagedLoadOptions {
  /** Paths per page (default {@link RESTORE_PAGE_ROWS}). */
  pageRows?: number;
  /** Takes each page as it is restored. A retry (a write landed mid-load) calls `onRetry` first: forget what pages gave you. */
  onPage?(files: readonly RestoredFile[]): void;
  onRetry?(): void;
  /** Hands the event loop back between pages (default: one `setImmediate`). */
  yieldLoop?(): Promise<void>;
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sameVersion = (a: FactStoreVersion, b: FactStoreVersion) => a.epoch === b.epoch && a.generation === b.generation;
const defaultYield = yieldToEventLoop;
const sameEntry = (a: FactManifestEntry, b: FactManifestEntry): boolean =>
  a.factsHash === b.factsHash && a.contentHash === b.contentHash && a.kinds.body === b.kinds.body && a.kinds.content === b.kinds.content && a.kinds.structure === b.kinds.structure;

async function loadOnce(port: FactStorePort, files: ReadonlyMap<string, FactManifestEntry>, opts: PagedLoadOptions): Promise<FactGraph> {
  const pageRows = Math.max(1, opts.pageRows ?? RESTORE_PAGE_ROWS);
  const yieldLoop = opts.yieldLoop ?? defaultYield;
  const objects = new Map<string, FileFacts>();
  const manifest = new Map<string, FactManifestEntry>();
  const paths = [...files.keys()].sort(compare);
  for (let at = 0; at < paths.length; at += pageRows) {
    if (at > 0) await yieldLoop();
    const page = paths.slice(at, at + pageRows);
    const wanted = [...new Set(page.map((p) => files.get(p)!.factsHash))].filter((h) => !objects.has(h));
    const json = wanted.length > 0 ? await port.getObjects(wanted) : new Map<string, string>();
    for (const hash of wanted) {
      const text = json.get(hash);
      if (text === undefined) throw new Error(`fact_store_object_missing:${hash}`);
      try {
        objects.set(hash, readFileFacts(JSON.parse(text) as FileFacts));
      } catch {
        throw new Error(`fact_store_object_corrupt:${hash}`);
      }
    }
    const restored: RestoredFile[] = [];
    for (const path of page) {
      const stored = files.get(path)!;
      const facts = objects.get(stored.factsHash)!;
      const entry: FactManifestEntry = { contentHash: facts.contentHash, factsHash: stored.factsHash, kinds: factKindHashes(facts) };
      if (!sameEntry(stored, entry)) throw new Error(`fact_store_manifest_corrupt:${path}`);
      manifest.set(path, entry);
      restored.push({ path, entry, facts });
    }
    opts.onPage?.(restored);
  }
  const derived = new Map<string, DerivedRow>();
  const rows = await port.derivedRows();
  for (const key of [...rows.keys()].sort(compare)) {
    const row = rows.get(key)!;
    if (derivedRowKey(row.rule, row.focus) !== key) throw new Error(`fact_store_derived_corrupt:${key}`);
    derived.set(key, row);
  }
  return { manifest, objects, derived };
}

/** The graph the store holds and the version it was read at, restored page by page (see the header). */
export async function loadFactGraphPaged(port: FactStorePort, opts: PagedLoadOptions = {}): Promise<StoredFactGraph> {
  for (let attempt = 0; attempt < FACT_STORE_LOAD_ATTEMPTS; attempt++) {
    if (attempt > 0) opts.onRetry?.();
    const stored = await port.readManifest();
    let graph: FactGraph;
    try {
      graph = await loadOnce(port, stored.files, opts);
    } catch (error) {
      if (!sameVersion(stored, await port.readVersion())) continue;
      throw error;
    }
    if (sameVersion(stored, await port.readVersion())) return { epoch: stored.epoch, generation: stored.generation, graph };
  }
  throw new Error("fact_store_generation_conflict:load");
}
