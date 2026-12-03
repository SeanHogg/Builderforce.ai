/**
 * What the graph worker keeps of the view graphs it built (AE-G077 Phase 4): the last few, per (root, query), each with the
 * signature of the knowledge file it was built from and its content version (`graphVersionOf`). A reopen asks for the same root and
 * query again:
 *
 *   - the file's signature is unchanged (nothing was committed since) ⇒ the build is NOT run again. A view that holds the cached
 *     version is answered `unchanged`; one that holds nothing (a second panel, a reload) is sent the cached graph's parts;
 *   - the signature moved ⇒ the entry is dropped and the graph is built afresh, and its version (a hash of the bounded graph's
 *     content, so a findings change at the same count still moves it) is what the view compares.
 *
 * At most {@link VIEW_CACHE_KEPT} entries (least recently used out first): a bounded graph is about 11 MB, so the worker's heap
 * holds a few, never one per root ever opened. Pure data; never imports `vscode`.
 */

import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { contentFingerprint, type StoredGraphRequest } from "./graphBuildProtocol";

/** Entries kept (an LRU of 3). */
export const VIEW_CACHE_KEPT = 3;

export interface CachedView {
  /** What the knowledge file looked like when this was built (`FolderStores` `signature`). */
  signature: string;
  /** `graphVersionOf` of {@link graph}. */
  version: string;
  graph: KnowledgeGraph;
}

/** The (root, query) a view build is cached under: everything of the request that shapes the graph. */
export function viewKeyOf(request: StoredGraphRequest): string {
  const shape = contentFingerprint(JSON.stringify([request.partitions ?? null, request.nearDuplicates ?? null]));
  return `${request.folderPath}|${request.rootId}|${JSON.stringify([request.focus ?? null, request.maxNodes ?? null])}|${shape}`;
}

export class ViewGraphCache {
  private readonly held = new Map<string, CachedView>();

  constructor(private readonly keep = VIEW_CACHE_KEPT) {}

  /** The entry for `key` when it was built from the file as `signature` says it is now (and now the most recently used); a stale one is dropped. */
  get(key: string, signature: string): CachedView | undefined {
    const entry = this.held.get(key);
    if (!entry) return undefined;
    this.held.delete(key);
    if (entry.signature !== signature) return undefined;
    this.held.set(key, entry);
    return entry;
  }

  set(key: string, entry: CachedView): void {
    this.held.delete(key);
    this.held.set(key, entry);
    while (this.held.size > this.keep) {
      const oldest = this.held.keys().next();
      if (oldest.done) break;
      this.held.delete(oldest.value);
    }
  }

  get size(): number {
    return this.held.size;
  }

  clear(): void {
    this.held.clear();
  }
}
