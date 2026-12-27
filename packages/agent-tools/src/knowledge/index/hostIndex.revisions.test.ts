/**
 * OWN-G035: two embedding revisions of one model (r1, r2) on the same workspace. The accepted list is mocked in, so these hold
 * whether or not the installed memory package declares it yet; `embeddingRevisions.test.ts` covers a package without it.
 */
import './historicalChain.test-util.js';
import { describe, expect, it, vi } from 'vitest';
import { EMBEDDER_CHAIN, formatEmbeddingFingerprint, loadKnowledgeIndex, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { HOST_EMBEDDER_OLDER_ENGINE } from './hostEmbedder.js';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { IndexUnreadableError, unembeddedMarkerPath } from './hostIndexStore.js';
import { knowledgeIndexPath, olderIndexPaths } from './persistence.js';
import { fileGraph, flakyReads, manualIdle, memoryFiles, scriptedEmbedder, type MemoryFiles } from './testkit.test-util.js';

vi.mock('@seanhogg/builderforce-memory/knowledge', async (original) => {
    const real = await original<typeof import('@seanhogg/builderforce-memory/knowledge')>();
    return { ...real, EMBEDDER_CHAIN: real.EMBEDDER_CHAIN.map((l, i) => (i === 0 ? { ...l, acceptedRevisions: ['r1', 'r2'] } : l)) };
});

const ROOT = 'repo';
const OLD_FILE = knowledgeIndexPath('/ws', ROOT, ['r1']);
const FILE = knowledgeIndexPath('/ws', ROOT);
const CLAIM = 'fact:claim:lease-end';
const claimGraph = (ref = CLAIM, label = 'The lease ends on 1 June.'): KnowledgeGraph => ({
    scope: { rootId: ROOT, packs: ['docs'], digest: 'd' },
    nodes: [{ ref, kind: 'claim', label, pack: 'docs', importance: 0.5, origin: 'judged' }],
    edges: [], findings: [], stats: { sources: 0, nodes: 1, stale: 0, truncated: false },
} as never);

const engine = (revision: string) => scriptedEmbedder(formatEmbeddingFingerprint({
    vendor: 'bfi', model: EMBEDDER_CHAIN[0]!.model, revision, dimension: 16, pooling: 'last-token', normalised: true,
}));

/** One app start on the workspace: `path` defaults to this build's file; an installed app knows only today's. */
function app(files: MemoryFiles, revision: string | undefined, path = FILE) {
    const embedder = revision ? engine(revision) : undefined;
    const errors: unknown[] = [];
    const notices: string[] = [];
    const idle = manualIdle();
    const index = createHostKnowledgeIndex({
        rootId: ROOT, path, files, idle, pause: async () => {}, embedder: async () => embedder,
        ...(path === FILE ? { olderPaths: olderIndexPaths('/ws', ROOT) } : {}),
        onError: (e) => errors.push(e), notice: (e) => notices.push(e.message),
    });
    return { index, idle, errors, notices, texts: embedder?.texts ?? [] };
}

async function saved(revision: string, path = FILE, files = memoryFiles()): Promise<MemoryFiles> {
    const { index } = app(files, revision, path);
    await index.upsertGraph(fileGraph(ROOT, 40));
    await index.upsertFromGraph(claimGraph());
    await index.flush();
    return files;
}

const bytesOf = (files: MemoryFiles, path = FILE): string => Buffer.from(files.store.get(path)!).toString('base64');
const denseFor = (files: MemoryFiles, revision: string, path = FILE): boolean =>
    loadKnowledgeIndex(files.store.get(path)!, engine(revision)).tiers().includes('dense');

describe('two revisions on one index', () => {
    it('regression: an r1 engine on an r1 index embeds nothing', async () => {
        const files = await saved('r1');
        const next = app(files, 'r1');
        await next.index.flush();
        expect(next.texts).toEqual([]);
        expect(next.notices).toEqual([]);
    });

    it('regression: an r2 engine on an r1 index answers at once, rebuilds once, and then searches by vector', async () => {
        const files = await saved('r1');
        const next = app(files, 'r2');
        expect((await next.index.recall('file7.ts')).tiers).toEqual(['exact', 'lexical']);
        await next.idle.run();
        expect((await next.index.recall('file7.ts')).tiers).toContain('dense');
        expect(next.texts.filter((t) => t !== 'file7.ts')).toHaveLength(41);
        expect(denseFor(files, 'r2')).toBe(true);
        const again = app(files, 'r2');
        await again.index.flush();
        expect(again.texts).toEqual([]);
    });

    it('regression: an older engine neither rebuilds nor overwrites newer vectors, and says why once', async () => {
        const files = await saved('r2');
        const before = bytesOf(files);
        const old = app(files, 'r1');
        await old.index.flush();
        await old.index.flush();
        const recall = await old.index.recall('file7.ts');
        expect(recall.tiers).toEqual(['exact', 'lexical']);
        expect(recall.hits.length).toBeGreaterThan(0);
        await old.index.similar(['fact:claim:x'], new Map([['fact:claim:x', 'The lease ends on 1 July.']]));
        await old.index.discardProvisional();
        await old.index.flush();
        expect(old.texts).toEqual([]);
        expect(old.notices).toHaveLength(1);
        expect(old.notices[0]).toMatch(new RegExp(`^${HOST_EMBEDDER_OLDER_ENGINE}: `));
        expect(old.errors).toEqual([]);
        expect(bytesOf(files)).toBe(before);
    });

    it('regression: what an older engine writes is saved beside the newer vectors, and the newer app embeds only those cards', async () => {
        const files = await saved('r2');
        const old = app(files, 'r1');
        await old.index.upsertGraph(fileGraph(ROOT, 2, 700));
        await old.index.upsertFromGraph(claimGraph('fact:claim:new', 'Rent is due on the first.'));
        await old.index.flush();
        expect(old.texts).toEqual([]);
        expect(denseFor(files, 'r2')).toBe(true);
        expect(files.store.has(unembeddedMarkerPath(FILE))).toBe(true);

        const next = app(files, 'r2');
        await next.index.size();
        expect(next.idle.pending()).toBe(true);
        await next.idle.run();
        expect(next.texts).toHaveLength(3);
        expect(next.notices).toEqual([]);
        expect(await next.index.size()).toBe(44);
        expect(files.store.has(unembeddedMarkerPath(FILE))).toBe(false);
        const again = app(files, 'r2');
        await again.index.flush();
        expect(again.texts).toEqual([]);
    });
});

describe('one file per embedding generation', () => {
    it('the name follows this build\'s newest accepted revision, and does not change while there is only r1', () => {
        expect(OLD_FILE).toMatch(/\/repo-[0-9a-f]{10}\.idx$/);
        expect(FILE).toBe(OLD_FILE.replace(/\.idx$/, '.r2.idx'));
        expect(olderIndexPaths('/ws', ROOT)).toEqual([OLD_FILE]);
        expect(olderIndexPaths('/ws', ROOT, ['r1'])).toEqual([]);
    });

    it('regression: the first open imports the older file, review claims included, and saves under the new name only', async () => {
        const files = await saved('r1', OLD_FILE);
        const before = bytesOf(files, OLD_FILE);
        const next = app(files, 'r2');
        expect((await next.index.search('lease ends')).map((h) => h.id)).toContain(CLAIM);
        await next.idle.run();
        expect(denseFor(files, 'r2')).toBe(true);
        expect(loadKnowledgeIndex(files.store.get(FILE)!).has(CLAIM)).toBe(true);
        expect(bytesOf(files, OLD_FILE)).toBe(before);
        expect([...files.store.keys()].sort()).toEqual([OLD_FILE, FILE].sort());
    });

    it('regression: with no engine the import is saved with its stored vectors untouched', async () => {
        const files = await saved('r1', OLD_FILE);
        const cold = app(files, undefined);
        await cold.index.size();
        expect(cold.idle.pending()).toBe(true);
        await cold.idle.run();
        expect(bytesOf(files)).toBe(bytesOf(files, OLD_FILE));
        expect(denseFor(files, 'r1')).toBe(true);
    });

    it('regression: an installed r1 app and a new app taking turns: the r2 file stays as it is and nothing is rebuilt again', async () => {
        const files = await saved('r1', OLD_FILE);
        await app(files, 'r2').index.flush();
        const newBytes = bytesOf(files);
        for (let turn = 0; turn < 3; turn++) {
            const installed = app(files, 'r1', OLD_FILE);
            await installed.index.upsertGraph(fileGraph(ROOT, 1, 800 + turn));
            await installed.index.flush();
            expect(installed.texts).toHaveLength(1);
            expect(bytesOf(files)).toBe(newBytes);
            const next = app(files, 'r2');
            await next.index.flush();
            expect(next.texts).toEqual([]);
            expect(bytesOf(files)).toBe(newBytes);
        }
        expect(denseFor(files, 'r1', OLD_FILE)).toBe(true);
    });

    it('regression: an older file that cannot be read is not "none": nothing is saved, a review write is refused, and it is imported once it reads', async () => {
        const files = await saved('r1', OLD_FILE);
        const reads = flakyReads(files);
        const read = files.read.bind(files);
        files.read = async (path) => (path === OLD_FILE ? read(path) : files.store.get(path));
        reads.fail(true);
        const next = app(files, 'r2');
        expect(await next.index.size()).toBe(0);
        await next.index.upsertGraph(fileGraph(ROOT, 2, 700));
        await next.index.flush();
        expect(files.store.has(FILE)).toBe(false);
        await expect(next.index.upsertFromGraph(claimGraph('fact:claim:new', 'Rent is due.'))).rejects.toBeInstanceOf(IndexUnreadableError);

        reads.fail(false);
        await next.index.upsertFromGraph(claimGraph('fact:claim:new', 'Rent is due.'));
        await next.index.flush();
        const now = loadKnowledgeIndex(files.store.get(FILE)!);
        expect(now.has(CLAIM)).toBe(true);
        expect(now.has('fact:claim:new')).toBe(true);
    });
});
