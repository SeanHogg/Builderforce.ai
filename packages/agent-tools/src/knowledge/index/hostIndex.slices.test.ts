/**
 * What the host index asks of an engine that can pause and hand over its terms (OWN-G042): the pairs in slices, and one set of
 * lexical terms across a replaced engine. The calls are put on the engine here, so the tests hold for a memory package without them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKnowledgeIndex, srcRef, type CooperativeBudget, type EmbedderPort, type SimilarPair } from '@seanhogg/builderforce-memory/knowledge';
import { createHostKnowledgeIndex } from './hostIndex.js';
import type { LoadedIndex } from './persistence.js';
import type { HostIndexOptions } from './hostIndexOptions.js';
import { deferred, fileGraph, manualIdle, memoryFiles, scriptedEmbedder, withinGuard } from './testkit.test-util.js';

type PairsOptions = Parameters<LoadedIndex['similarPairs']>[0];
type Engine = {
    similarPairs(o: PairsOptions): SimilarPair[];
    similarPairsCooperative?(o: PairsOptions, budget: CooperativeBudget): Promise<SimilarPair[]>;
    takeTermsFrom?(other: LoadedIndex): void;
};
const proto = Object.getPrototypeOf(createKnowledgeIndex()) as Engine;
const own = Object.fromEntries((['similarPairsCooperative', 'takeTermsFrom'] as const).map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)]));

const ROOT = 'repo';
const PATH = '/ws/x.idx';
const refOf = (i: number): string => srcRef(ROOT, `src/mod${i % 7}/file${i}.ts`);

function host(embedder: () => EmbedderPort | undefined, options: Partial<HostIndexOptions> = {}) {
    const errors: unknown[] = [];
    const idle = manualIdle();
    const index = createHostKnowledgeIndex({
        rootId: ROOT, path: PATH, files: memoryFiles(), idle, pause: async () => {}, embedder: async () => embedder(), onError: (e) => errors.push(e), notice: () => {},
        ...options,
    });
    return { index, idle, errors };
}

const pairsInSlices = vi.fn<NonNullable<Engine['similarPairsCooperative']>>();
const taken: Array<{ by: LoadedIndex; from: LoadedIndex }> = [];

beforeEach(() => {
    taken.length = 0;
    pairsInSlices.mockReset().mockImplementation(async function (this: Engine, opts) { return this.similarPairs(opts); });
    proto.similarPairsCooperative = pairsInSlices;
    proto.takeTermsFrom = function (this: Engine, from) { taken.push({ by: this as unknown as LoadedIndex, from }); };
});
afterEach(() => {
    for (const [k, was] of Object.entries(own)) {
        if (was) Object.defineProperty(proto, k, was);
        else delete proto[k as keyof Engine];
    }
});

describe('near-duplicates in slices', () => {
    async function indexed(options?: Partial<HostIndexOptions>) {
        const it = host(() => scriptedEmbedder('m'), options);
        await it.index.upsertGraph(fileGraph(ROOT, 60));
        await it.index.flush();
        return it;
    }

    it('regression: a review\'s pairs are found in slices', async () => {
        const { index } = await indexed();
        const pairs = await index.similar([refOf(3)]);
        expect(pairs.length).toBeGreaterThan(0);
        expect(pairsInSlices).toHaveBeenCalledTimes(1);
        expect(pairsInSlices.mock.calls[0]![1]).toMatchObject({ due: expect.any(Function), pause: expect.any(Function) });
    });

    it('regression: the lens\'s pairs are the synchronous ones, found once for callers at once and then kept until a write', async () => {
        const { index } = await indexed();
        const [a, b] = await Promise.all([index.nearDuplicatesCooperative!(), index.nearDuplicatesCooperative!()]);
        expect(a!.length).toBeGreaterThan(0);
        expect(b).toBe(a);
        expect(index.nearDuplicates()).toBe(a);
        expect(await index.nearDuplicatesCooperative!()).toBe(a);
        expect(pairsInSlices).toHaveBeenCalledTimes(1);
        await index.upsertGraph(fileGraph(ROOT, 1, 600));
        await index.nearDuplicatesCooperative!();
        expect(pairsInSlices).toHaveBeenCalledTimes(2);
    });

    it('regression: the lens does not wait for a load; a pass that fails is reported and tried again, and unknown when that fails too', async () => {
        const { index, errors } = await indexed();
        const fresh = host(() => undefined);
        expect(await fresh.index.nearDuplicatesCooperative!()).toEqual([]);
        expect(pairsInSlices).not.toHaveBeenCalled();
        const [first, second] = [new Error('changed while it was read'), new Error('and again')];
        pairsInSlices.mockRejectedValueOnce(first).mockRejectedValueOnce(second);
        expect(await index.nearDuplicatesCooperative!()).toBeUndefined();
        expect(errors).toEqual([first, second]);
        pairsInSlices.mockRejectedValueOnce(first);
        expect((await index.nearDuplicatesCooperative!())!.length).toBeGreaterThan(0);
        expect(errors).toEqual([first, second, first]);
    });

    /** A drain that ends when the test says so, and a pairs pass that is overtaken by a write because of it. */
    function overtaken() {
        const waiting = deferred();
        let stopWaiting!: () => void;
        return {
            readDrain: { timer: (fire: () => void) => { stopWaiting = fire; waiting.resolve(); return () => {}; } },
            /** What `pass` answers when `write` gives up on its first attempt, and lands before that goes on. */
            async answer<T>(pass: () => Promise<T>, write: () => Promise<void>): Promise<T> {
                const entered = deferred();
                const over = deferred();
                pairsInSlices.mockImplementationOnce(async () => { entered.resolve(); await over.promise; throw new Error('changed while it was read'); });
                const answer = pass();
                await withinGuard(entered.promise);
                const landed = write();
                await withinGuard(waiting.promise);
                stopWaiting();
                await withinGuard(landed);
                over.resolve();
                return withinGuard(answer);
            },
        };
    }

    it('regression: a pass that a write stopped waiting for is made again after the write', async () => {
        const drain = overtaken();
        const { index, errors } = await indexed({ readDrain: drain.readDrain });
        const pairs = await drain.answer(() => index.nearDuplicatesCooperative!(), () => index.upsertGraph(fileGraph(ROOT, 1, 700)));
        expect(pairsInSlices).toHaveBeenCalledTimes(2);
        expect(pairs!.length).toBeGreaterThan(0);
        expect(pairs).toEqual(index.nearDuplicates());
        expect(errors.map(String)).toEqual([expect.stringMatching(/the write proceeds without them/), expect.stringMatching(/changed while/)]);
    });

    it('regression: so is a review\'s, while the index waits for its vectors', async () => {
        const stored = memoryFiles();
        const { index: cold } = host(() => undefined, { files: stored });
        await cold.upsertGraph(fileGraph(ROOT, 60));
        await cold.flush();
        const drain = overtaken();
        const { index, errors } = host(() => scriptedEmbedder('m'), { files: stored, readDrain: drain.readDrain });
        await index.size();
        expect(await drain.answer(() => index.similar([refOf(3)]), () => index.upsertGraph(fileGraph(ROOT, 1, 700)))).toEqual([]);
        expect(pairsInSlices).toHaveBeenCalledTimes(2);
        expect(errors.map(String)).toEqual([expect.stringMatching(/the write proceeds without them/), expect.stringMatching(/changed while/)]);
    });

    it('regression: pairs of an engine that was replaced meanwhile are not kept', async () => {
        const { index } = await indexed();
        const entered = deferred();
        const release = deferred();
        pairsInSlices.mockImplementationOnce(async () => { entered.resolve(); await release.promise; return []; });
        const pass = index.nearDuplicatesCooperative!();
        await withinGuard(entered.promise);
        (index as unknown as { index: LoadedIndex }).index = createKnowledgeIndex();
        release.resolve();
        expect(await pass).toEqual([]);
        pairsInSlices.mockClear();
        await index.nearDuplicatesCooperative!();
        expect(pairsInSlices).toHaveBeenCalledTimes(1);
    });

    it('regression: a write waits for the pass, a search does not, and pairs from before the write are not kept', async () => {
        const { index } = await indexed();
        const entered = deferred();
        const release = deferred();
        pairsInSlices.mockImplementationOnce(async () => {
            entered.resolve();
            await release.promise;
            return [];
        });
        const pass = index.nearDuplicatesCooperative!();
        await withinGuard(entered.promise);
        expect((await withinGuard(index.search('file7.ts'))).length).toBeGreaterThan(0);
        const write = index.upsertGraph(fileGraph(ROOT, 1, 700));
        let landed = false;
        void write.then(() => { landed = true; });
        await new Promise((r) => setTimeout(r, 20));
        expect(landed).toBe(false);
        release.resolve();
        expect(await pass).toEqual([]);
        await withinGuard(write);
        expect((await index.nearDuplicatesCooperative!())!.length).toBeGreaterThan(0);
    });
});

describe('the lexical terms of a replaced engine', () => {
    it('regression: a changed embedder\'s rebind and rebuild each take them from the engine they replace', async () => {
        let embedder = scriptedEmbedder('old');
        const { index, errors } = host(() => embedder);
        const live = () => (index as unknown as { index: LoadedIndex }).index;
        await index.upsertGraph(fileGraph(ROOT, 40));
        await index.flush();
        taken.length = 0;
        const first = live();
        embedder = scriptedEmbedder('new');
        await index.flush();
        expect(errors).toEqual([]);
        expect(taken).toHaveLength(2);
        expect(taken[0]!.from).toBe(first);
        expect(taken[1]!.from).toBe(taken[0]!.by);
        expect(taken[1]!.by).toBe(live());
    });
});
