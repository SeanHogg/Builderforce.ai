/**
 * MEM-09 × #6350: a refresh now stages every chunk's cards before one commit (`hostIndexCommit.ts`), so the staged cards of
 * the whole refresh are alive at once. What the host index RETAINS after the commit must still be the #6350 budget
 * (`indexMemory.profile.test.ts`): one record per node, the meta text clamped to META_TEXT_EXCERPT — no staged copy kept.
 */

import { describe, expect, it } from 'vitest';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { HitMeta } from './contract.js';
import { UPSERT_SLICE } from './cooperativeUpsert.js';
import { createHostKnowledgeIndex, META_TEXT_EXCERPT } from './hostIndex.js';
import { HIT_EXCERPT_CHARS } from './renderHits.js';
import { bucketEmbedder, manualIdle, memoryFiles } from './testkit.test-util.js';

const PROSE =
    'The tenant pays rent on the first of the month through the resident portal. Late fees ' +
    'accrue after the fifth. A maintenance request is triaged by severity and assigned to an ' +
    'approved vendor. The ledger records every charge and payment against the unit.';
/** Three chunks, each more than one engine slice, as a multi-chunk seed stages them. */
const CHUNKS = 3;
const PER_CHUNK = UPSERT_SLICE + 44;

/** One chunk of doc-section cards whose text is far longer than the host's clamp. */
function sectionChunk(chunk: number): KnowledgeGraph {
    const nodes = Array.from({ length: PER_CHUNK }, (_, i) => ({
        ref: `src:repo::docs/guide${chunk}.md#section-${i}`, kind: 'section', label: `Section ${chunk}.${i}`, pack: 'docs', importance: 0.5,
        origin: 'judged', area: `src:repo::docs`, partition: 'docs',
        badges: { breadcrumb: `Guide ${chunk} › Section ${i}`, excerpt: `${PROSE} [chunk ${chunk} section ${i}]`.slice(0, 400) },
    }));
    return {
        scope: { rootId: 'repo', packs: ['docs'], digest: `chunk-${chunk}` },
        nodes, edges: [], findings: [], stats: { sources: 0, nodes: PER_CHUNK, stale: 0, truncated: false },
    } as never;
}

describe('host knowledge index — retained memory under a multi-chunk commit (#6350, MEM-09)', () => {
    it('regression: a multi-chunk seed committed as one revision keeps the #6350 budget: one record per node and every retained meta text within META_TEXT_EXCERPT', async () => {
        const embedder = bucketEmbedder('profile-v1', 384);
        const index = createHostKnowledgeIndex({ rootId: 'repo', path: 'repo.idx', files: memoryFiles(), idle: manualIdle(), embedder: async () => embedder });
        await index.commitGraphs(Array.from({ length: CHUNKS }, (_, c) => ({ graph: sectionChunk(c) })));

        const nodes = CHUNKS * PER_CHUNK;
        expect(await index.size()).toBe(nodes);
        const host = index as unknown as { meta: Map<string, HitMeta>; hashes: Map<string, string>; adjacency: Map<string, unknown[]> };
        // Exactly one record per node: nothing staged is kept beside them.
        expect(host.meta.size).toBe(nodes);
        expect(host.hashes.size).toBe(nodes);
        expect(host.adjacency.size).toBe(0);

        let longest = 0;
        let retained = 0;
        for (const m of host.meta.values()) {
            longest = Math.max(longest, m.text?.length ?? 0);
            retained += m.text?.length ?? 0;
        }
        expect(longest).toBeLessThanOrEqual(META_TEXT_EXCERPT);
        // Not vacuous: the cards are longer than what the renderer shows, so without the clamp the host would keep more.
        expect(longest).toBeGreaterThan(HIT_EXCERPT_CHARS);
        expect(retained).toBeLessThanOrEqual(nodes * META_TEXT_EXCERPT);
    }, 60_000);
});
