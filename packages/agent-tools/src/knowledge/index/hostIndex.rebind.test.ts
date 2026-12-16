import { describe, expect, it } from 'vitest';
import { srcRef, type EmbedderPort, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { knowledgeIndexPath } from './persistence.js';
import { bucketEmbedder, manualIdle, memoryFiles } from './testkit.test-util.js';

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);

/** A graph of files with no edges: each node's card is its own. */
function graphOf(paths: string[]): KnowledgeGraph {
    const nodes = paths.map((p) => ({ ref: srcRef(ROOT, p), kind: 'file', label: p.slice(p.lastIndexOf('/') + 1), pack: 'code', importance: 0.5, origin: 'extracted' }));
    return {
        scope: { rootId: ROOT, packs: ['code'], digest: 'd' },
        nodes, edges: [], findings: [],
        stats: { sources: nodes.length, nodes: nodes.length, stale: 0, truncated: false },
    } as never;
}

describe('host knowledge index — reads after the idle pass rebinds the index', () => {
    it('regression: once a warm embedder appears and the idle pass rebinds, reads use the LIVE index — they see later upserts and the dense tier', async () => {
        let warm: EmbedderPort | undefined;
        const index = createHostKnowledgeIndex({
            rootId: ROOT, path: PATH, files: memoryFiles(), idle: manualIdle(), pause: async () => {},
            embedder: async () => warm,
        });
        // Loaded with no warm embedder: exact + lexical only.
        await index.upsertFromGraph(graphOf(['src/billing/invoice.ts', 'src/auth/session.ts']));
        expect((await index.recall('invoice')).tiers).toEqual(['exact', 'lexical']);

        // The embedder warms; the idle pass rebinds the index to it and re-embeds every card.
        warm = bucketEmbedder();
        await index.flush();

        const quokka = srcRef(ROOT, 'src/zoo/quokka.ts');
        await index.upsertGraph(graphOf(['src/zoo/quokka.ts']));
        expect((await index.search('quokka')).map((h) => h.id)).toContain(quokka);
        const recall = await index.recall('quokka');
        expect(recall.tiers).toContain('dense');
        expect(recall.hits.map((h) => h.id)).toContain(quokka);
        expect(await index.size()).toBe(3);
        expect(recall.digest).toBe(await index.digest());
    });

    it('regression: a remove after the rebind is seen by reads', async () => {
        let warm: EmbedderPort | undefined;
        const index = createHostKnowledgeIndex({
            rootId: ROOT, path: PATH, files: memoryFiles(), idle: manualIdle(), pause: async () => {},
            embedder: async () => warm,
        });
        await index.upsertFromGraph(graphOf(['src/a.ts', 'src/b.ts']));
        warm = bucketEmbedder();
        await index.flush();
        index.remove([srcRef(ROOT, 'src/a.ts')]);
        // `remove` runs in the background on the exclusive chain: an empty flush queues behind it.
        await index.flush();
        expect(await index.size()).toBe(1);
        expect((await index.search('a.ts')).map((h) => h.id)).not.toContain(srcRef(ROOT, 'src/a.ts'));
    });
});
