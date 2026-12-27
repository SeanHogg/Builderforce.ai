/**
 * Two apps on one index file (OWN-G035): a save never writes over what the other app saved, only one of them re-embeds the
 * index at a time, and what an interrupted rebuild left goes away without touching the other's files.
 */
import './historicalChain.test-util.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMBEDDER_CHAIN, formatEmbeddingFingerprint, loadKnowledgeIndex, srcRef, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import { LOCK_STALE_MS } from '../replicaLock.js';
import { EmbedderRebuild, REBUILD_RETRY_MS } from './embedderRebuild.js';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { unembeddedMarkerPath } from './hostIndexStore.js';
import { SAVE_LOCK_WAIT_MS, tryIndexLock } from './indexLock.js';
import { partialVectorsPath } from './partialVectors.js';
import { knowledgeIndexPath } from './persistence.js';
import { fileGraph, manualIdle, memoryFiles, scriptedEmbedder, sharedDisk, type MemoryFiles } from './testkit.test-util.js';

vi.mock('@seanhogg/builderforce-memory/knowledge', async (original) => {
    const real = await original<typeof import('@seanhogg/builderforce-memory/knowledge')>();
    return { ...real, EMBEDDER_CHAIN: real.EMBEDDER_CHAIN.map((l, i) => (i === 0 ? { ...l, acceptedRevisions: ['r1', 'r2'] } : l)) };
});

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);
const engine = (revision: string) => scriptedEmbedder(formatEmbeddingFingerprint({
    vendor: 'bfi', model: EMBEDDER_CHAIN[0]!.model, revision, dimension: 16, pooling: 'last-token', normalised: true,
}));
const refOf = (i: number): string => srcRef(ROOT, `src/mod${i % 7}/file${i}.ts`);

function app(files: MemoryFiles, embedder: EmbedderPort | undefined) {
    const errors: unknown[] = [];
    const idle = manualIdle();
    const index = createHostKnowledgeIndex({
        rootId: ROOT, path: PATH, files, idle, pause: async () => {}, embedder: async () => embedder, onError: (e) => errors.push(e), notice: () => {},
    });
    return { index, idle, errors };
}

/** `n` cards saved with vectors of `embedder`. */
async function saved(files: MemoryFiles, embedder: EmbedderPort | undefined, n = 40): Promise<MemoryFiles> {
    const { index } = app(files, embedder);
    await index.upsertGraph(fileGraph(ROOT, n));
    await index.flush();
    return files;
}

const onDisk = (files: MemoryFiles, embedder?: EmbedderPort) => loadKnowledgeIndex(files.store.get(PATH)!, embedder);

afterEach(() => {
    vi.restoreAllMocks();
});

describe('two apps save one index', () => {
    it.each([['with locks', sharedDisk], ['on a host without them', memoryFiles]])(
        'regression: the second save keeps what the first one wrote, and each app\'s removals (%s)', async (_, disk) => {
            const files = await saved(disk(), undefined);
            const a = app(files, undefined);
            const b = app(files, undefined);
            await Promise.all([a.index.size(), b.index.size()]);
            await b.index.upsertGraph(fileGraph(ROOT, 2, 500));
            b.index.remove([refOf(1)]);
            await b.index.flush();
            await a.index.upsertGraph(fileGraph(ROOT, 1, 700));
            a.index.remove([refOf(2)]);
            await a.index.flush();

            const file = onDisk(files);
            expect([refOf(500), refOf(501), refOf(700)].map((id) => file.has(id))).toEqual([true, true, true]);
            expect([refOf(1), refOf(2)].map((id) => file.has(id))).toEqual([false, false]);
            expect(file.size()).toBe(41);
            expect(await a.index.digest()).toBe(file.digest());
            expect([...a.errors, ...b.errors]).toEqual([]);
        });

    it('regression: an r1 app does not write over the r2 vectors another app saved meanwhile; its own cards join them', async () => {
        const files = await saved(sharedDisk(), engine('r1'));
        const old = app(files, engine('r1'));
        await old.index.size();
        await app(files, engine('r2')).index.flush();
        expect(onDisk(files, engine('r2')).tiers()).toContain('dense');

        await old.index.upsertGraph(fileGraph(ROOT, 1, 700));
        await old.index.flush();
        const file = onDisk(files, engine('r2'));
        expect(file.tiers()).toContain('dense');
        expect(file.has(refOf(700))).toBe(true);
        expect(files.store.has(unembeddedMarkerPath(PATH))).toBe(true);
        expect((await old.index.recall('file7.ts')).tiers).toEqual(['exact', 'lexical']);

        const next = engine('r2');
        await app(files, next).index.flush();
        expect(next.texts).toHaveLength(1);
        expect(old.errors).toEqual([]);
    });

    it('a file that was deleted, or holds nothing that loads, is written again', async () => {
        const files = await saved(sharedDisk(), undefined);
        const { index } = app(files, undefined);
        await index.size();
        files.store.delete(PATH);
        await index.upsertGraph(fileGraph(ROOT, 1, 700));
        await index.flush();
        expect(onDisk(files).size()).toBe(41);
        files.store.set(PATH, Uint8Array.of(1, 2, 3));
        await index.upsertGraph(fileGraph(ROOT, 1, 701));
        await index.flush();
        expect(onDisk(files).size()).toBe(42);
    });

    it('waits for the other app\'s save, gives up after a while, and takes the lock of an app that died', async () => {
        const files = await saved(sharedDisk(), undefined);
        const { index } = app(files, undefined);
        await index.upsertGraph(fileGraph(ROOT, 1, 700));
        const held = (await tryIndexLock(files, PATH, 'save'))!;
        // Earlier saves read the lock too: the clock may only move once THIS save has looked at it, so after it set its deadline.
        files.reads.length = 0;
        const before = files.store.get(PATH)!;
        const now = Date.now.bind(Date);
        let ahead = 0;
        vi.spyOn(Date, 'now').mockImplementation(() => now() + ahead);
        const waiting = index.flush();
        waiting.catch(() => undefined);
        await vi.waitFor(() => expect(files.reads.some((p) => p.endsWith('.lock'))).toBe(true));
        ahead = SAVE_LOCK_WAIT_MS;
        await expect(waiting).rejects.toThrow(/another app holds the lock/);
        expect(files.store.get(PATH)).toBe(before);
        ahead = SAVE_LOCK_WAIT_MS + LOCK_STALE_MS;
        await index.flush();
        expect(onDisk(files).size()).toBe(41);
        await held.release();
    });
});

describe('two apps re-embed one index', () => {
    it('regression: one of them does it; the other embeds nothing and has the vectors from the file at its next try', async () => {
        const files = await saved(sharedDisk(), scriptedEmbedder('old-model'));
        const [first, second] = [scriptedEmbedder('new-model'), scriptedEmbedder('new-model')];
        // As in another process: this one's rebuilds take turns, so the first app's lock is taken by hand.
        const lock = (await tryIndexLock(files, PATH, 'rebuild'))!;
        const b = app(files, second);
        await b.index.size();
        await b.idle.run();
        expect(second.texts).toEqual([]);
        expect(b.errors).toEqual([]);
        await lock.release();
        await app(files, first).index.flush();
        expect(first.texts).toHaveLength(40);

        await b.index.search('file7.ts');
        expect(b.idle.pending()).toBe(false);
        const now = Date.now();
        vi.spyOn(Date, 'now').mockReturnValue(now + REBUILD_RETRY_MS + 1);
        await b.index.search('file7.ts');
        await vi.waitFor(() => expect(b.idle.pending()).toBe(true));
        vi.restoreAllMocks();
        await b.idle.run();
        expect(second.texts).toEqual([]);
        expect((await b.index.recall('file7.ts')).tiers).toContain('dense');
    });
});

describe('what an interrupted rebuild left', () => {
    const leftovers = (files: MemoryFiles) => [...files.store.keys()].filter((p) => p !== PATH);
    const TEMP = `${partialVectorsPath(PATH, 4)}.0123456789ab.tmp`;

    it('regression: files after a gap and the temp file of a killed write are deleted; another index\'s are not', async () => {
        const files = await saved(sharedDisk(), engine('r1'));
        const other = `${PATH}x.vectors-0`;
        for (const path of [partialVectorsPath(PATH, 3), TEMP, other]) files.store.set(path, Uint8Array.of(1));
        await app(files, engine('r1')).index.flush();
        expect(leftovers(files)).toEqual([other]);
    });

    it('regression: nothing is deleted while another app is rebuilding', async () => {
        const files = await saved(sharedDisk(), engine('r1'));
        files.store.set(TEMP, Uint8Array.of(1));
        const lock = (await tryIndexLock(files, PATH, 'rebuild'))!;
        const { index } = app(files, engine('r1'));
        await index.flush();
        expect(files.store.has(TEMP)).toBe(true);
        await lock.release();
        await index.flush();
        expect(leftovers(files)).toEqual([]);
    });

    it('regression: a search the swap lets in leaves no partial file behind', async () => {
        const files = await saved(sharedDisk(), scriptedEmbedder('old-model'));
        const embedder = scriptedEmbedder('new-model');
        // The query's vector comes after the rebuild is over, as from a busy engine.
        embedder.before = (texts) => (texts.includes('a query') ? new Promise((resolve) => setTimeout(resolve, 50)) : undefined);
        let live = onDisk(files, embedder);
        const searches: Array<Promise<unknown>> = [];
        const errors: unknown[] = [];
        const rebuild = new EmbedderRebuild({
            rootId: ROOT, files, path: PATH, onError: (e) => errors.push(e),
            host: {
                live: () => live,
                bound: () => embedder.fingerprint,
                unembedded: () => false,
                exclusive: (work) => work(),
                takeIn: async () => {},
                swap: async (next) => {
                    live = next;
                    searches.push(next.search('a query'));
                },
                persist: async () => {
                    files.store.set(PATH, live.serialize());
                    return true;
                },
            },
        });
        await rebuild.run(embedder);
        await Promise.all(searches);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(embedder.texts).toContain('a query');
        expect(errors).toEqual([]);
        expect(leftovers(files)).toEqual([]);
    });
});
