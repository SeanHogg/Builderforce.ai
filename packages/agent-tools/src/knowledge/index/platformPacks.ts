/**
 * knowledge/index/platformPacks.ts — the PLATFORM half of the portable-pack seam (PRD 40, "The seam: pack registry →
 * retrieval port"): an uploaded pack is a knowledge root of the project (`pack:` host segment), so the platform's registry
 * is the project's scopes of `kind === 'pack'` and its retrieval port is the SAME `packRetrievalPort` over `searchRecall` —
 * the platform's search plus one graph hop per pack root. No second merge, no second retrieval: `withPacks` composes them
 * with a host's own recall.
 *
 * Every host that reads the platform's packs — the browser (`@builderforce/knowledge-browser` re-exports these as its
 * `browserPack*`), and the acceptance tests that prove an IDE-exported pack is recalled there (MEM-13) — calls these,
 * over a structural slice of THE knowledge client. Pure: no fetch of its own.
 */

import type { IndexHit, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { packRetrievalPort, type KnowledgePackEntry, type PackRegistry, type PackRetrievalPort } from './packRetrieval.js';
import { searchRecall } from './searchRecall.js';

/** One root as the platform lists it (`GET …/knowledge/scopes`). */
export interface PlatformScope {
    rootId: string;
    title?: string;
    kind?: string;
    lastReviewedAt?: string;
    provenance?: KnowledgePackEntry['provenance'];
}

/** The slice of the knowledge client the pack seam reads (a `KnowledgeClient` satisfies it). */
export interface PlatformPackClient {
    scopes(): Promise<readonly PlatformScope[]>;
    search(rootId: string, q: string, k?: number): Promise<IndexHit[]>;
    graph(rootId: string, q?: { focus?: string[] }): Promise<KnowledgeGraph | null>;
}

const entryOf = (scope: PlatformScope): KnowledgePackEntry => ({
    name: scope.rootId,
    rootId: scope.rootId,
    title: scope.title || scope.rootId,
    loadedAt: scope.lastReviewedAt ?? '',
    ...(scope.provenance ? { provenance: scope.provenance } : {}),
});

/** Every pack uploaded to the project the client is bound to (its scopes of kind `pack`). */
export function platformPackRegistry(client: Pick<PlatformPackClient, 'scopes'>): PackRegistry {
    return {
        async list() {
            return (await client.scopes()).filter((s) => s.kind === 'pack').map(entryOf);
        },
    };
}

/** The packs `selected` (root ids) out of `registry` — what an Evermind that chose its packs retrieves from. */
export function selectedPackRegistry(registry: PackRegistry, selected: readonly string[]): PackRegistry {
    const wanted = new Set(selected);
    return { list: async () => (await registry.list()).filter((e) => wanted.has(e.rootId)) };
}

/** The retrieval port over the platform: search + one graph hop per pack root, merged by `mergeRecalls`. */
export function platformPackRetrieval(client: Pick<PlatformPackClient, 'search' | 'graph'>): PackRetrievalPort {
    return packRetrievalPort({
        indexOf: (rootId) => searchRecall({
            search: (q, k) => client.search(rootId, q, k),
            graph: (focus) => client.graph(rootId, { focus }),
        }),
    });
}
