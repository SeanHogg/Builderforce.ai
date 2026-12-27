/**
 * The default embedder becomes another model (the declared chain with Qwen before Bonsai): a workspace indexed under the old
 * default is embedded again in a file of its own, and an app of the old build keeps its file.
 */
import './historicalChain.test-util.js';
import { describe, expect, it, vi } from 'vitest';
import { EMBEDDER_CHAIN, loadKnowledgeIndex, parseEmbeddingFingerprint } from '@seanhogg/builderforce-memory/knowledge';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { indexFileName, knowledgeIndexPath, olderIndexPaths } from './persistence.js';
import { BONSAI_LINK, QWEN_LINK, fingerprintOf } from './qwenLink.test-util.js';
import { fileGraph, manualIdle, memoryFiles, scriptedEmbedder, sharedDisk, type MemoryFiles } from './testkit.test-util.js';

vi.mock('@seanhogg/builderforce-memory/knowledge', async (original) => {
    const real = await original<typeof import('@seanhogg/builderforce-memory/knowledge')>();
    const bonsai = real.EMBEDDER_CHAIN.find((l) => l.id === 'bonsai');
    const old = { ...bonsai!, acceptedRevisions: ['r1', 'r2'] };
    const next = { ...old, id: 'qwen3-embedding', model: 'qwen3-embedding-0.6b-q8_0', revision: 'r3', acceptedRevisions: ['r3'], engineKey: 'qwen3-embedding-0.6b' };
    return { ...real, EMBEDDER_CHAIN: [next, old, ...real.EMBEDDER_CHAIN.filter((l) => l.engine !== 'bfi')] };
});

const ROOT = 'repo';
/** What a build whose default is still Bonsai names its file. */
const BEFORE = ['r1', 'r2'];
const OLD_FILE = knowledgeIndexPath('/ws', ROOT, BEFORE);
const FILE = knowledgeIndexPath('/ws', ROOT);

function app(files: MemoryFiles, build: 'old' | 'new') {
    const embedder = scriptedEmbedder(build === 'old' ? fingerprintOf(BONSAI_LINK, 'r2') : fingerprintOf(QWEN_LINK, 'r3'));
    const errors: unknown[] = [];
    const idle = manualIdle();
    const index = createHostKnowledgeIndex({
        rootId: ROOT, files, idle, pause: async () => {}, embedder: async () => embedder,
        path: build === 'old' ? OLD_FILE : FILE,
        olderPaths: build === 'old' ? olderIndexPaths('/ws', ROOT, BEFORE) : olderIndexPaths('/ws', ROOT),
        onError: (e) => errors.push(e),
    });
    return { index, idle, errors, embedder };
}

async function indexed(): Promise<MemoryFiles> {
    const files = sharedDisk();
    const { index } = app(files, 'old');
    await index.upsertGraph(fileGraph(ROOT, 40));
    await index.flush();
    return files;
}

const bytesOf = (files: MemoryFiles, path: string): string => Buffer.from(files.store.get(path)!).toString('base64');

describe('another default model', () => {
    it('regression: has its own file, and starts from the files of the default before it', () => {
        expect(EMBEDDER_CHAIN[0]!.model).toBe(QWEN_LINK.model);
        expect(FILE).toMatch(/\.qwen3-embedding-0\.6b-q8_0\.r3\.idx$/);
        expect(olderIndexPaths('/ws', ROOT)).toEqual([OLD_FILE, `/ws/${OLD_FILE.split('/').slice(2, -1).join('/')}/${indexFileName(ROOT, ['r1'])}`]);
    });

    it('regression: the old index answers while the cards are embedded again, and its file is not written to', async () => {
        const files = await indexed();
        const before = bytesOf(files, OLD_FILE);
        const next = app(files, 'new');
        let during: Awaited<ReturnType<typeof next.index.recall>> | undefined;
        next.embedder.before = async (texts) => {
            if (during || texts.length < 2) return;
            next.embedder.before = undefined;
            during = await next.index.recall('file7.ts');
        };
        expect((await next.index.recall('file7.ts')).tiers).toEqual(['exact', 'lexical']);
        await next.idle.run();
        expect(during!.tiers).toEqual(['exact', 'lexical']);
        expect(during!.hits[0]!.id).toContain('file7.ts');
        expect((await next.index.recall('file7.ts')).tiers).toContain('dense');
        expect(next.embedder.texts.filter((t) => t !== 'file7.ts')).toHaveLength(40);
        expect(bytesOf(files, OLD_FILE)).toBe(before);
        // One model's vectors in each file, never both.
        expect(loadKnowledgeIndex(files.store.get(FILE)!, next.embedder).tiers()).toContain('dense');
        expect(loadKnowledgeIndex(files.store.get(FILE)!, app(files, 'old').embedder).tiers()).not.toContain('dense');
        expect(parseEmbeddingFingerprint(next.embedder.fingerprint)?.model).toBe(QWEN_LINK.model);
        expect(next.errors).toEqual([]);
    });

    it('regression: an app of the old default taking turns with it neither embeds again nor touches the new file', async () => {
        const files = await indexed();
        await app(files, 'new').index.flush();
        const newBytes = bytesOf(files, FILE);
        for (let turn = 0; turn < 3; turn++) {
            const old = app(files, 'old');
            await old.index.upsertGraph(fileGraph(ROOT, 1, 800 + turn));
            await old.index.flush();
            expect(old.embedder.texts).toHaveLength(1);
            const next = app(files, 'new');
            await next.index.flush();
            expect(next.embedder.texts).toEqual([]);
            expect(bytesOf(files, FILE)).toBe(newBytes);
        }
        expect(loadKnowledgeIndex(files.store.get(OLD_FILE)!, app(files, 'old').embedder).tiers()).toContain('dense');
    });
});
