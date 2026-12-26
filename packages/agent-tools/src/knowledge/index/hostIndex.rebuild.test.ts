/**
 * OWN-G033: a changed embedder means every card is embedded again. That runs beside the live index (`embedderRebuild.ts`):
 * searches and writes go on, the result is what a plain compaction gives, and an interrupted run goes on where it stopped
 * (`partialVectors.ts`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadKnowledgeIndex, srcRef, type EmbedderPort, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { OPEN_ROUNDS, REBUILD_RETRY_MS } from './embedderRebuild.js';
import { HOST_EMBEDDER_REBUILDING, HOST_EMBEDDER_REBUILT } from './hostEmbedder.js';
import { createHostKnowledgeIndex, type HostIndexOptions } from './hostIndex.js';
import { partialVectorsPath } from './partialVectors.js';
import { knowledgeIndexPath } from './persistence.js';
import { createKnowledgeIndexRegistry } from './registry.js';
import { deferred, fileGraph, manualIdle, memoryFiles, scriptedEmbedder, withinGuard, type MemoryFiles } from './testkit.test-util.js';

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);
const BATCH = 256;

type Embedder = ReturnType<typeof scriptedEmbedder>;

function host(files: MemoryFiles, embedder: EmbedderPort | (() => EmbedderPort | undefined) | undefined, over: Partial<HostIndexOptions> = {}) {
    const errors: unknown[] = [];
    const notices: string[] = [];
    const idle = manualIdle();
    const index = createHostKnowledgeIndex({
        rootId: ROOT, path: PATH, files, idle, pause: async () => {},
        embedder: async () => (typeof embedder === 'function' ? embedder() : embedder),
        onError: (e) => errors.push(e), notice: (e) => notices.push(e.message), ...over,
    });
    return { index, idle, errors, notices };
}

/** Files holding an index of `n` cards embedded by `old-model`. */
async function storedByOld(n: number, path = PATH, files = memoryFiles()): Promise<MemoryFiles> {
    const { index } = host(files, scriptedEmbedder('old-model'), { path });
    await index.upsertGraph(fileGraph(ROOT, n));
    await index.flush();
    return files;
}

/** What a plain load and compaction under `new-model` makes of the stored bytes. */
async function compacted(bytes: Uint8Array): Promise<Uint8Array> {
    const plain = loadKnowledgeIndex(bytes, scriptedEmbedder('new-model'));
    await plain.compact();
    return plain.serialize();
}

/** Parks the next embedding until `release`. */
function park(embedder: Embedder): { entered: Promise<void>; release: () => void } {
    const entered = deferred();
    const gate = deferred();
    embedder.before = () => {
        embedder.before = undefined;
        entered.resolve();
        return gate.promise;
    };
    return { entered: entered.promise, release: () => gate.resolve() };
}

/** File `i`'s card with one more search key: the card really changes (a file card's text is its path, so a label would not). */
const rekeyed = (i: number, key: string): [KnowledgeGraph, ReadonlyMap<string, readonly string[]>] => [fileGraph(ROOT, 1, i), new Map([[refOf(i), [key]]])];
const refOf = (i: number): string => srcRef(ROOT, `src/mod${i % 7}/file${i}.ts`);
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const partials = (files: MemoryFiles): string[] => [...files.store.keys()].filter((p) => p.startsWith(`${PATH}.vectors-`));

afterEach(() => {
    vi.restoreAllMocks();
});

describe('host knowledge index — re-embedding under a changed embedder', () => {
    it('regression: searches answer from exact + lexical for the whole re-embedding, and by vector after it', async () => {
        const files = await storedByOld(300);
        const embedder = scriptedEmbedder('new-model');
        const { index, notices, errors } = host(files, embedder);
        const parked = park(embedder);
        const flushed = index.flush();
        await withinGuard(parked.entered);

        const during = await withinGuard(index.recall('file7.ts'));
        expect(during.tiers).toEqual(['exact', 'lexical']);
        expect(during.hits.map((h) => h.id)).toContain(refOf(7));
        expect(await withinGuard(index.size())).toBe(300);
        expect(notices).toHaveLength(1);
        expect(notices[0]).toMatch(new RegExp(`^${HOST_EMBEDDER_REBUILDING}: `));

        parked.release();
        await flushed;
        expect((await index.recall('file7.ts')).tiers).toContain('dense');
        expect(notices[1]).toMatch(new RegExp(`^${HOST_EMBEDDER_REBUILT}: `));
        expect(notices).toHaveLength(2);
        expect(errors).toEqual([]);
    });

    it('regression: the saved index is byte for byte what a plain compaction under the new embedder gives', async () => {
        const files = await storedByOld(600);
        const expected = await compacted(files.store.get(PATH)!);
        await host(files, scriptedEmbedder('new-model')).index.flush();
        expect(same(files.store.get(PATH)!, expected)).toBe(true);
        expect([...files.store.keys()]).toEqual([PATH]);
    });

    it('regression: cards written, changed, removed and put back during the re-embedding are all right after the swap', async () => {
        const files = await storedByOld(300);
        const change = async (index: ReturnType<typeof host>['index']) => {
            await index.upsertGraph(fileGraph(ROOT, 5, 1000));
            await index.upsertGraph(...rekeyed(3, 'renamedCard'));
            index.remove([refOf(4), refOf(5)]);
            await index.upsertGraph(fileGraph(ROOT, 1, 5));
            await index.digest();
        };
        // The same changes on the old embedder, then a plain compaction under the new one.
        const reference = await storedByOld(300);
        const old = host(reference, scriptedEmbedder('old-model'));
        await change(old.index);
        await old.index.flush();

        const embedder = scriptedEmbedder('new-model');
        const { index, errors } = host(files, embedder);
        const parked = park(embedder);
        const flushed = index.flush();
        await withinGuard(parked.entered);
        await withinGuard(change(index));
        parked.release();
        await flushed;

        expect(errors).toEqual([]);
        expect(await index.size()).toBe(304);
        const ids = async (q: string) => (await index.search(q)).map((h) => h.id);
        expect(await ids('renamedCard')).toContain(refOf(3));
        expect(await ids('file1002.ts')).toContain(refOf(1002));
        expect(await ids('file5.ts')).toContain(refOf(5));
        expect(await ids('file4.ts')).not.toContain(refOf(4));
        expect(same(files.store.get(PATH)!, await compacted(reference.store.get(PATH)!))).toBe(true);
        // Each text once (the 305 cards and the 4 queries): the second round embedded only what was new.
        expect(embedder.texts).toHaveLength(309);
        expect(new Set(embedder.texts).size).toBe(309);
    });

    it('ends although a write arrives in every round: the last round holds the writes', async () => {
        const files = await storedByOld(20);
        const embedder = scriptedEmbedder('new-model');
        const { index, errors } = host(files, embedder);
        let rounds = 0;
        const writes: Array<Promise<void>> = [];
        embedder.before = async () => {
            rounds++;
            const write = index.upsertGraph(fileGraph(ROOT, 1, 500 + rounds));
            writes.push(write);
            // Landed before this round ends, except in the last round, which holds it.
            if (rounds <= OPEN_ROUNDS) await write;
            if (rounds > OPEN_ROUNDS) embedder.before = undefined;
        };
        await withinGuard(index.flush(), 10_000);
        await Promise.all(writes);
        expect(rounds).toBe(OPEN_ROUNDS + 1);
        expect(errors).toEqual([]);
        expect(await index.size()).toBe(20 + rounds);
        expect((await index.recall('file501.ts')).tiers).toContain('dense');
    });

    it.each([1, OPEN_ROUNDS])('regression: writes in %i rounds cost one compaction, not one a round', async (busy) => {
        const files = await storedByOld(20);
        const embedder = scriptedEmbedder('new-model');
        const { index, errors } = host(files, embedder);
        await index.size();
        const engine = Object.getPrototypeOf(loadKnowledgeIndex(files.store.get(PATH)!)) as { compact(): Promise<void> };
        const compact = engine.compact;
        let compactions = 0;
        vi.spyOn(engine, 'compact').mockImplementation(async function (this: typeof engine) {
            await compact.call(this);
            compactions++;
        });
        let rounds = 0;
        embedder.before = async () => {
            if (rounds < busy) await index.upsertGraph(fileGraph(ROOT, 1, 500 + rounds++));
        };
        await withinGuard(index.flush(), 10_000);
        expect(compactions).toBe(1);
        expect(errors).toEqual([]);
        embedder.before = undefined;
        expect(await index.size()).toBe(20 + busy);
        expect((await index.recall('file500.ts')).tiers).toContain('dense');
        expect(loadKnowledgeIndex(files.store.get(PATH)!, embedder).storage().nodes).toBe(20 + busy);
    });

    it('regression: after an interruption the next session embeds only the cards that were not finished', async () => {
        const files = await storedByOld(3 * BATCH);
        const expected = await compacted(files.store.get(PATH)!);
        const before = files.store.get(PATH)!.slice();
        const first = scriptedEmbedder('new-model');
        first.before = () => { if (first.texts.length >= 2 * BATCH) throw new Error('closed'); };
        await host(files, first).index.flush();
        expect(first.texts).toHaveLength(2 * BATCH);
        expect(partials(files)).toHaveLength(2);
        expect(same(files.store.get(PATH)!, before)).toBe(true);

        // A start with no warm model yet (the usual one) leaves the progress alone, writes included.
        const cold = host(files, undefined);
        await cold.index.flush();
        expect(partials(files)).toHaveLength(2);

        const second = scriptedEmbedder('new-model');
        const next = host(files, second);
        await next.index.flush();
        expect(second.texts).toHaveLength(BATCH);
        expect(second.texts.filter((t) => first.texts.includes(t))).toEqual([]);
        expect(next.notices[0]).toContain(`${2 * BATCH} already done`);
        expect(same(files.store.get(PATH)!, expected)).toBe(true);
        expect([...files.store.keys()]).toEqual([PATH]);
    });

    it('regression: a damaged partial file is reported and only its cards are embedded again', async () => {
        const files = await storedByOld(3 * BATCH);
        const expected = await compacted(files.store.get(PATH)!);
        const first = scriptedEmbedder('new-model');
        first.before = () => { if (first.texts.length >= 2 * BATCH) throw new Error('closed'); };
        await host(files, first).index.flush();
        files.store.get(partialVectorsPath(PATH, 0))![200]! ^= 1;

        const second = scriptedEmbedder('new-model');
        const { index, errors } = host(files, second);
        await index.flush();
        expect(errors).toHaveLength(1);
        expect(String(errors[0])).toMatch(/vectors-0 is damaged and is ignored/);
        expect(second.texts).toHaveLength(2 * BATCH);
        expect(same(files.store.get(PATH)!, expected)).toBe(true);
        expect([...files.store.keys()]).toEqual([PATH]);
    });

    it('partial vectors of another embedder are deleted, never used', async () => {
        const files = await storedByOld(2 * BATCH);
        const first = scriptedEmbedder('middle-model');
        first.before = () => { if (first.texts.length >= BATCH) throw new Error('closed'); };
        await host(files, first).index.flush();
        expect(partials(files)).toHaveLength(1);
        const second = scriptedEmbedder('new-model');
        await host(files, second).index.flush();
        expect(second.texts).toHaveLength(2 * BATCH);
        expect([...files.store.keys()]).toEqual([PATH]);
    });

    it('the embedder changing again mid-rebuild drops that rebuild: the index ends on the last one, with no vector of the other', async () => {
        const files = await storedByOld(2 * BATCH);
        const expected = await compacted(files.store.get(PATH)!);
        const middle = scriptedEmbedder('middle-model');
        const last = scriptedEmbedder('new-model');
        let warm: Embedder = middle;
        const { index, errors } = host(files, () => warm);
        const parked = park(middle);
        const first = index.flush();
        await withinGuard(parked.entered);
        warm = last;
        const second = index.flush();
        await index.digest();
        parked.release();
        await Promise.all([first, second]);
        expect(middle.texts).toHaveLength(BATCH);
        expect(errors).toEqual([]);
        expect(same(files.store.get(PATH)!, expected)).toBe(true);
    });

    it('regression: a failed embedding is reported and leaves search working; the next pass retries it, and nothing loops', async () => {
        const files = await storedByOld(50);
        const embedder = scriptedEmbedder('new-model');
        let tries = 0;
        embedder.before = () => { tries++; throw new Error('model crashed'); };
        const { index, idle, errors } = host(files, embedder);
        await index.size();
        await idle.run();
        expect(tries).toBe(1);
        expect(errors.map(String)).toEqual(['Error: model crashed']);
        expect(idle.pending()).toBe(false);

        // Searches go on, and do not ask for another try before the retry time.
        const recall = await index.recall('file7.ts');
        expect(recall.tiers).toEqual(['exact', 'lexical']);
        expect(recall.hits.map((h) => h.id)).toContain(refOf(7));
        await Promise.resolve();
        expect(idle.pending()).toBe(false);
        const now = Date.now();
        vi.spyOn(Date, 'now').mockReturnValue(now + REBUILD_RETRY_MS + 1);
        await index.search('file7.ts');
        await vi.waitFor(() => expect(idle.pending()).toBe(true));
        vi.restoreAllMocks();

        embedder.before = undefined;
        await idle.run();
        expect((await index.recall('file7.ts')).tiers).toContain('dense');
        expect(errors).toHaveLength(1);
    });

    it('a partial file that cannot be written is reported once, and the rebuild still ends', async () => {
        const files = await storedByOld(2 * BATCH);
        const write = files.write.bind(files);
        files.write = async (path, bytes) => {
            if (path.includes('.vectors-')) throw new Error('disk full');
            return write(path, bytes);
        };
        const { index, errors } = host(files, scriptedEmbedder('new-model'));
        await index.flush();
        expect(errors.map(String)).toEqual(['Error: disk full']);
        expect((await index.recall('file7.ts')).tiers).toContain('dense');
    });

    it('regression: similar() during a re-embedding answers at once, without the claims it cannot compare yet, and embeds nothing', async () => {
        const files = await storedByOld(300);
        const embedder = scriptedEmbedder('new-model');
        const { index } = host(files, embedder);
        await index.size();
        const similar = () => index.similar([refOf(9000)], new Map([[refOf(9000), 'file7.ts src/mod0/file7.ts']]));
        const parked = park(embedder);
        const flushed = index.flush();
        await withinGuard(parked.entered);
        expect(await withinGuard(similar())).toEqual([]);
        expect(await index.size()).toBe(300);
        expect(embedder.texts).toEqual([]);
        parked.release();
        await flushed;
        expect((await similar()).length).toBeGreaterThan(0);
    });

    it('regression: no embedder leaves the stored vectors as they are, writes included, and they serve again when it is back', async () => {
        const files = await storedByOld(50);
        const before = files.store.get(PATH)!.slice();
        const cold = host(files, undefined);
        await cold.index.flush();
        expect(same(files.store.get(PATH)!, before)).toBe(true);
        await cold.index.upsertGraph(fileGraph(ROOT, 2, 700));
        await cold.index.flush();

        const embedder = scriptedEmbedder('old-model');
        const back = host(files, embedder);
        expect((await back.index.recall('file700.ts')).tiers).toContain('dense');
        embedder.texts.length = 0;
        await back.index.flush();
        // Only the two cards written without an embedder.
        expect(embedder.texts).toHaveLength(2);
        expect(back.notices).toEqual([]);
        expect([...files.store.keys()]).toEqual([PATH]);
        embedder.texts.length = 0;
        const again = host(files, embedder);
        await again.index.flush();
        expect(embedder.texts).toEqual([]);
    });
});

describe('several indexes on one model', () => {
    it('regression: every root that needs it is rebuilt, one after another, from one shared idle scheduler', async () => {
        const files = memoryFiles();
        const roots = ['a', 'b', 'c'];
        const make = (embedder: EmbedderPort, idle = manualIdle()) => createKnowledgeIndexRegistry({
            workspaceRoots: () => ['/ws'], rootIdOf: () => 'ws', files, idle, embedder: async () => embedder,
        });
        const old = make(scriptedEmbedder('old-model'));
        for (const root of roots) {
            await old.get(root).upsertGraph(fileGraph(root, 2 * BATCH));
            await old.get(root).flush();
        }

        const embedder = scriptedEmbedder('new-model');
        const order: string[] = [];
        let running = 0;
        embedder.before = async (texts) => {
            expect(++running).toBe(1);
            order.push(texts.length === BATCH ? 'full' : 'part');
            await new Promise((r) => setTimeout(r, 5));
            running--;
        };
        const idle = manualIdle();
        const registry = make(embedder, idle);
        for (const root of roots) await registry.get(root).size();
        // The pass itself does not wait for the rebuilds.
        await withinGuard(idle.run());
        for (const root of roots) await registry.get(root).flush();
        embedder.before = undefined;
        for (const root of roots) expect((await registry.get(root).recall('file7.ts')).tiers).toContain('dense');
        expect(order).toHaveLength(6);
    });
});
