/**
 * The host index's idle work when something around it fails (OWN-G033, OWN-G042): a save, a sink, a hung embedder, an
 * embedder that was away.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadKnowledgeIndex, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import { OPEN_ROUNDS, REBUILD_RETRY_MS } from './embedderRebuild.js';
import { HOST_EMBEDDER_REBUILT } from './hostEmbedder.js';
import { createHostKnowledgeIndex, type HostIndexOptions } from './hostIndex.js';
import { knowledgeIndexPath } from './persistence.js';
import { fileGraph, manualIdle, memoryFiles, scriptedEmbedder, withinGuard, type MemoryFiles } from './testkit.test-util.js';

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);

function host(files: MemoryFiles, embedder: () => EmbedderPort | undefined, over: Partial<HostIndexOptions> = {}) {
    const errors: unknown[] = [];
    const notices: string[] = [];
    const idle = manualIdle();
    const index = createHostKnowledgeIndex({
        rootId: ROOT, path: PATH, files, idle, pause: async () => {}, embedder: async () => embedder(),
        onError: (e) => errors.push(e), notice: (e) => notices.push(e.message), ...over,
    });
    return { index, idle, errors, notices };
}

async function storedByOld(n: number): Promise<MemoryFiles> {
    const files = memoryFiles();
    const old = scriptedEmbedder('old-model');
    const { index } = host(files, () => old);
    await index.upsertGraph(fileGraph(ROOT, n));
    await index.flush();
    return files;
}

const dense = async (index: ReturnType<typeof host>['index']) => (await index.recall('file7.ts')).tiers.includes('dense');

afterEach(() => {
    vi.restoreAllMocks();
});

describe('a rebuild that cannot be saved', () => {
    it('regression: is reported as a save that failed, says the vectors are back, and is saved a while later without embedding again', async () => {
        const files = await storedByOld(50);
        const rename = files.rename.bind(files);
        let locked = true;
        files.rename = async (from, to) => {
            if (locked && to === PATH) throw new Error('EPERM');
            return rename(from, to);
        };
        const embedder = scriptedEmbedder('new-model');
        const { index, idle, errors, notices } = host(files, () => embedder);
        await index.size();
        await idle.run();
        expect(errors.map(String)).toEqual(['Error: EPERM']);
        expect(notices.at(-1)).toMatch(new RegExp(`^${HOST_EMBEDDER_REBUILT}: `));
        expect(await dense(index)).toBe(true);
        // Kept until the index is on disk.
        expect([...files.store.keys()].some((p) => p.includes('.vectors-'))).toBe(true);

        // Searches do not ask for another try at once, only after the retry time; and once it is saved, never again.
        expect(idle.pending()).toBe(false);
        const start = Date.now();
        const clock = vi.spyOn(Date, 'now').mockReturnValue(start + REBUILD_RETRY_MS + 1);
        await index.search('file7.ts');
        await vi.waitFor(() => expect(idle.pending()).toBe(true));
        locked = false;
        const cards = () => embedder.texts.filter((t) => t !== 'file7.ts').length;
        expect(cards()).toBe(50);
        await idle.run();
        expect(cards()).toBe(50);
        expect([...files.store.keys()]).toEqual([PATH]);
        expect(loadKnowledgeIndex(files.store.get(PATH)!, embedder).tiers()).toContain('dense');
        clock.mockReturnValue(start + 3 * REBUILD_RETRY_MS);
        await index.search('file7.ts');
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(idle.pending()).toBe(false);
    });
});

describe('a sink that throws', () => {
    it('regression: stops no later rebuild, and what it was told goes to the console', async () => {
        const console_ = vi.spyOn(console, 'error').mockImplementation(() => {});
        const files = await storedByOld(20);
        const broken = scriptedEmbedder('new-model');
        broken.before = () => { throw new Error('model crashed'); };
        const first = host(files, () => broken, { onError: () => { throw new Error('sink gone'); } });
        await withinGuard(first.index.flush());
        expect(JSON.stringify(console_.mock.calls.map(([, told]) => Object.values(told as object).map(String)))).toMatch(/model crashed.*sink gone/);

        const second = host(files, () => scriptedEmbedder('new-model'), { notice: () => { throw new Error('sink gone'); } });
        await withinGuard(second.index.flush());
        expect(await dense(second.index)).toBe(true);
        expect(second.errors).toEqual([]);
    });
});

describe('an embedder that hangs', () => {
    it.each([1, OPEN_ROUNDS + 1])('regression: in call %i it is given up, so writes and other indexes go on', async (hangsAt) => {
        const files = await storedByOld(20);
        const hung = scriptedEmbedder('new-model');
        let calls = 0;
        const { index, errors } = host(files, () => hung, { embedDeadlineMs: () => 50 });
        hung.before = async () => {
            if (++calls === hangsAt) return new Promise<void>(() => {});
            // A write in every open round, so the last one holds the writes.
            await index.upsertGraph(fileGraph(ROOT, 1, 500 + calls));
        };
        await withinGuard(index.flush(), 5_000);
        expect(calls).toBe(hangsAt);
        expect(errors.map(String)).toEqual([expect.stringMatching(/did not settle within 50 ms/)]);
        await withinGuard(index.upsertGraph(fileGraph(ROOT, 1, 900)));

        const other = host(await storedByOld(20), () => scriptedEmbedder('new-model'));
        await withinGuard(other.index.flush());
        expect(await dense(other.index)).toBe(true);
    });
});

describe('a card written while the embedder was away', () => {
    it('gets its vector although the index was never compacted before', async () => {
        const files = memoryFiles();
        const embedder = scriptedEmbedder('new-model');
        let warm: EmbedderPort | undefined = embedder;
        const { index } = host(files, () => warm);
        // Written with vectors; the pass that would compact them finds no embedder.
        await index.upsertGraph(fileGraph(ROOT, 30));
        warm = undefined;
        await index.flush();
        await index.upsertGraph(fileGraph(ROOT, 1, 700));
        await index.flush();
        expect(loadKnowledgeIndex(files.store.get(PATH)!, embedder).storage().nodes).toBe(0);

        embedder.texts.length = 0;
        warm = embedder;
        await index.flush();
        expect(embedder.texts).toHaveLength(1);
        const stored = loadKnowledgeIndex(files.store.get(PATH)!, embedder);
        expect(stored.storage().nodes).toBe(31);
        expect([...files.store.keys()]).toEqual([PATH]);
    });

    it('regression: also after a restart, when the app was closed in between', async () => {
        const files = memoryFiles();
        const embedder = scriptedEmbedder('new-model');
        let warm: EmbedderPort | undefined = embedder;
        const first = host(files, () => warm);
        await first.index.upsertGraph(fileGraph(ROOT, 30));
        warm = undefined;
        await first.index.flush();
        await first.index.upsertGraph(fileGraph(ROOT, 1, 700));
        await first.index.flush();
        embedder.texts.length = 0;
        warm = embedder;
        await host(files, () => warm).index.flush();
        expect(embedder.texts).toHaveLength(1);
        expect(loadKnowledgeIndex(files.store.get(PATH)!, embedder).storage().nodes).toBe(31);
    });
});
