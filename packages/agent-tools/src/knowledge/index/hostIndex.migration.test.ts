/** Real declarations from memory. Historical two-generation tests use an older, mocked declaration. */
import './historicalChain.test-util.js';
import { describe, expect, it } from 'vitest';
import { EMBEDDER_CHAIN, loadKnowledgeIndex, srcRef, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { partialVectorsPath } from './partialVectors.js';
import { knowledgeIndexPath } from './persistence.js';
import { fingerprintOf } from './qwenLink.test-util.js';
import { createKnowledgeIndexRegistry } from './registry.js';
import { fileGraph, manualIdle, scriptedEmbedder, sharedDisk, type MemoryFiles } from './testkit.test-util.js';

const root = 'repo';
const legacy = knowledgeIndexPath('/ws', root, ['r1']);
const second = knowledgeIndexPath('/ws', root, ['r1', 'r2']);
const native = knowledgeIndexPath('/ws', root);
const browser = legacy.replace(/\.idx$/, '.r4-web.idx');
const engine = (revision: string) => scriptedEmbedder(fingerprintOf(EMBEDDER_CHAIN[0]!, revision));

async function previous(path: string, count = 40) {
    const files = sharedDisk();
    const port = engine(path === legacy ? 'r1' : 'r2');
    const old = createHostKnowledgeIndex({ rootId: root, path, files, idle: manualIdle(), embedder: async () => port });
    await old.upsertGraph(fileGraph(root, count));
    await old.flush();
    return files;
}

function open(files: MemoryFiles, port?: EmbedderPort, embeddingHost: 'native' | 'web' = 'native') {
    const errors: unknown[] = [];
    const index = createKnowledgeIndexRegistry({
        workspaceRoots: () => ['/ws'], rootIdOf: () => root, files, idle: manualIdle(),
        embeddingHost, embedder: async () => port, onError: e => errors.push(e),
    }).get(root);
    return { index, errors };
}

describe('Bonsai host migration', () => {
    it.each([legacy, second])('regression: migrate %s to isolated host files, keeping text live and the original bytes intact', async path => {
        const files = await previous(path);
        const before = files.store.get(path)!.slice();
        expect(native).toBe(legacy.replace(/\.idx$/, '.r4.idx'));
        for (const [host, own, sibling, target] of [['native', 'r4', 'r4-web', native], ['web', 'r4-web', 'r4', browser]] as const) {
            const cold = open(files, undefined, host);
            await cold.index.flush();
            expect(files.store.get(target)).toEqual(before);
            const refused = open(files, engine(sibling), host);
            await refused.index.flush();
            await refused.index.flush();
            expect(refused.errors.map(String)).toEqual([expect.stringContaining('Incompatible embedding revision')]);
            expect(files.store.get(target)).toEqual(before);
            const port = engine(own);
            const next = open(files, port, host);
            const result = await next.index.recall('file7.ts');
            expect(result.tiers).toEqual(['exact', 'lexical']);
            expect(result.hits.length).toBeGreaterThan(0);
            await next.index.flush();
            expect(port.texts).toHaveLength(40);
            const bytes = files.store.get(target)!;
            expect(loadKnowledgeIndex(bytes, port).tiers()).toContain('dense');
            expect(loadKnowledgeIndex(bytes, engine(sibling)).tiers()).not.toContain('dense');
            const older = engine('r2');
            await open(files, older, host).index.flush();
            expect(older.texts).toEqual([]);
            expect(files.store.get(target)).toEqual(bytes);
            expect(files.store.get(path)).toEqual(before);
            expect(next.errors).toEqual([]);
        }
    });

    it('regression: an interrupted r4 migration resumes only its own batches after a cold start', async () => {
        const files = await previous(second, 512);
        const before = files.store.get(second)!.slice();
        const first = engine('r4');
        first.before = () => { if (first.texts.length >= 256) throw new Error('cancelled'); };
        const interrupted = open(files, first);
        await interrupted.index.flush();
        expect(interrupted.errors.map(String).join()).toContain('cancelled');
        expect(files.store.has(partialVectorsPath(native, 0))).toBe(true);
        expect(loadKnowledgeIndex(files.store.get(native)!, first).tiers()).not.toContain('dense');
        await open(files).index.flush();
        const next = engine('r4');
        await open(files, next).index.flush();
        expect(next.texts).toHaveLength(256);
        expect(next.texts.some(t => first.texts.includes(t))).toBe(false);
        expect(files.store.has(partialVectorsPath(native, 0))).toBe(false);
        expect(loadKnowledgeIndex(files.store.get(native)!, next).tiers()).toContain('dense');
        expect(files.store.get(second)).toEqual(before);
    });

    it('regression: a stale r2 writer on the new generation keeps committed r4 vectors and its own new card', async () => {
        const files = await previous(second);
        const before = files.store.get(second)!.slice();
        const stale = open(files, engine('r2'));
        await stale.index.size();
        await open(files, engine('r4')).index.flush();
        await stale.index.upsertGraph(fileGraph(root, 1, 700));
        await stale.index.flush();
        const next = engine('r4');
        const disk = loadKnowledgeIndex(files.store.get(native)!, next);
        expect(disk.tiers()).toContain('dense');
        expect(disk.has(srcRef(root, 'src/mod0/file700.ts'))).toBe(true);
        await open(files, next).index.flush();
        expect(next.texts).toHaveLength(1);
        expect(files.store.get(second)).toEqual(before);
        expect(stale.errors).toEqual([]);
    });
});
