import { describe, expect, it } from 'vitest';
import {
    EMBEDDER_CHAIN, QWEN3_EMBEDDING, embedderChainFor, loadKnowledgeIndex, parseEmbeddingFingerprint,
} from '@seanhogg/builderforce-memory/knowledge';
import { bonsaiEmbedderSource, bonsaiPort, defaultEmbedderLink, type BfiTextEmbedder } from './bonsaiEmbedder.js';
import { resolveWarmEmbedder } from './embedderChain.js';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { generalEmbedderLink, nativeEmbedderChain } from './nativeEmbedders.js';
import { knowledgeIndexPath, olderIndexPaths } from './persistence.js';
import { fingerprintOf } from './qwenLink.test-util.js';
import { fileGraph, manualIdle, scriptedEmbedder, sharedDisk } from './testkit.test-util.js';

const engine = (revision: string, dimensions: number, textsSeen: string[] = []): BfiTextEmbedder => ({
    async embed(texts) {
        textsSeen.push(...texts);
        return {
            revision, dimensions, pooling: 'last-token', normalised: true,
            vectors: texts.map(() => Float32Array.from({ length: dimensions }, (_, i) => i === 0 ? 1 : 0)),
        };
    },
});

describe('native default opt-in', () => {
    it('regression: only the upgraded native hosts choose Qwen', () => {
        expect(nativeEmbedderChain().map(link => link.id)).toEqual(['qwen3-embedding', 'bonsai', 'cloud-failover']);
        expect(defaultEmbedderLink()).toBe(QWEN3_EMBEDDING);
        expect(generalEmbedderLink()).toBe(EMBEDDER_CHAIN[0]);
        expect(embedderChainFor('browser').map(link => link.id)).toEqual(['bonsai']);
        expect(embedderChainFor('api').map(link => link.id)).toEqual(['cloud-failover']);
    });

    it('regression: supplied files retain their local identity and general recipe', async () => {
        const idle = manualIdle();
        const source = bonsaiEmbedderSource({
            idle, engine: engine('r4', 4), stamp: () => 'custom@1', localModelId: () => 'custom', stated: async () => 'r4',
        });
        expect(source.warm()).toBe(false);
        await idle.run();
        const port = await resolveWarmEmbedder([source]);
        expect(parseEmbeddingFingerprint(port?.fingerprint)).toMatchObject({ vendor: 'local', model: 'custom', revision: 'r4', dimension: 4 });
        expect(port?.ranking).toBeUndefined();
    });

    it('regression: rebuild Qwen from the most recent Bonsai cards, without reusing or replacing the older vectors', async () => {
        const rootId = 'repo';
        const files = sharedDisk();
        const path = knowledgeIndexPath('/ws', rootId);
        const olderPaths = olderIndexPaths('/ws', rootId);
        expect(path).toMatch(/\.qwen3-embedding-0\.6b-q8_0\.r3\.idx$/);
        expect(olderPaths).toEqual(['.r4', '.r2', ''].map(suffix => path.replace('.qwen3-embedding-0.6b-q8_0.r3.idx', suffix + '.idx')));
        const old = scriptedEmbedder(fingerprintOf(generalEmbedderLink(), 'r4'));
        const previous = createHostKnowledgeIndex({ rootId, files, path: olderPaths[0]!, idle: manualIdle(), embedder: async () => old });
        await previous.upsertGraph(fileGraph(rootId, 12));
        await previous.flush();
        const original = files.store.get(olderPaths[0]!)!.slice();
        const texts: string[] = [];
        const port = await bonsaiPort(engine('r3', 1024, texts), defaultEmbedderLink(), async () => 'r3');
        expect(port.ranking).toEqual({ rrfK: 10, vectorWeight: 3 });
        texts.length = 0;
        const next = createHostKnowledgeIndex({ rootId, path, olderPaths, files, idle: manualIdle(), embedder: async () => port });
        expect((await next.recall('file7.ts')).tiers).toEqual(['exact', 'lexical']);
        await next.flush();
        expect(texts).toHaveLength(12);
        expect(loadKnowledgeIndex(files.store.get(path)!, port).tiers()).toContain('dense');
        expect(loadKnowledgeIndex(files.store.get(path)!, old).tiers()).not.toContain('dense');
        expect(files.store.get(olderPaths[0]!)).toEqual(original);
    });
});
