/**
 * G128: the host index's load and its gate. The engine is published only once whole (its stored signatures recorded), so
 * reads, exclusive sections and `nearDuplicates` wait through the load; a failed load is retried and clears `mutating`; and a
 * reload while the seed is still running asks for one more seed after it, never a second one beside it. A read parked at the
 * gate behind a commit whose rollback fails too observes the reloaded last good revision, never the half write.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKnowledgeIndex, loadKnowledgeIndex, type IndexDoc } from '@seanhogg/builderforce-memory/knowledge';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { knowledgeIndexPath } from './persistence.js';
import { deferred, failCommitAndRollback, fileGraph, manualIdle, memoryFiles, pendingAfter, withinGuard } from './testkit.test-util.js';

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);
const STORED = 25;

type Engine = { upsert(docs: IndexDoc[]): Promise<void>; similarPairs(o: unknown): unknown[] };
const engineProto = Object.getPrototypeOf(createKnowledgeIndex()) as Engine;
type Internals = { index: unknown; mutating: boolean; churn: number };
const internals = (index: unknown): Internals => index as Internals;

/** Files holding a persisted index of {@link STORED} cards. */
async function storedFiles() {
    const files = memoryFiles();
    const first = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle() });
    await first.upsertGraph(fileGraph(ROOT, STORED));
    await first.flush();
    return files;
}

/** An injected yield that, once armed, parks at its next ask until released; counts every ask. */
function parkingPause() {
    let asks = 0;
    let park: { entered: () => void; gate: Promise<void> } | undefined;
    const pause = async (): Promise<void> => {
        asks++;
        const p = park;
        park = undefined;
        if (p) {
            p.entered();
            await p.gate;
        }
    };
    const arm = () => {
        const entered = deferred();
        const gate = deferred();
        park = { entered: entered.resolve, gate: gate.promise };
        return { parked: entered.promise, release: gate.resolve };
    };
    return { pause, arm, asks: () => asks };
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('host knowledge index — load and gate (G128)', () => {
    it('regression: reads issued while the stored signatures are loading wait for the whole load; nearDuplicates sees no part-loaded engine', async () => {
        const files = await storedFiles();
        const p = parkingPause();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle(), pause: p.pause });
        const similarPairs = vi.spyOn(engineProto, 'similarPairs');
        const { parked, release } = p.arm();

        const asksAtResolve: number[] = [];
        const first = index.size().then((n) => { asksAtResolve.push(p.asks()); return n; });
        await withinGuard(parked);
        expect(p.asks()).toBe(1);
        const second = index.digest().then((d) => { asksAtResolve.push(p.asks()); return d; });
        expect(await pendingAfter(first)).toBe(true);
        expect(await pendingAfter(second)).toBe(true);
        // Nothing published yet: the synchronous lens computes nothing over a part-loaded host.
        expect(internals(index).index).toBeUndefined();
        expect(index.nearDuplicates()).toEqual([]);
        expect(similarPairs).not.toHaveBeenCalled();

        release();
        expect(await withinGuard(first)).toBe(STORED);
        expect(await withinGuard(second)).toBe(loadKnowledgeIndex(files.store.get(PATH)!).digest());
        // Both resolved only after every stored card's signature was recorded (one ask per card).
        expect(asksAtResolve).toEqual([STORED, STORED]);
    });

    it('regression: an exclusive section issued while the stored signatures are loading starts on the whole load — an unchanged re-upsert adds no churn', async () => {
        const files = await storedFiles();
        const p = parkingPause();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle(), pause: p.pause });
        const original = engineProto.upsert;
        const asksAtUpsert: number[] = [];
        vi.spyOn(engineProto, 'upsert').mockImplementation(async function (this: Engine, docs: IndexDoc[]) {
            asksAtUpsert.push(p.asks());
            return original.call(this, docs);
        });
        const { parked, release } = p.arm();

        const reading = index.size();
        await withinGuard(parked);
        const writing = index.upsertGraph(fileGraph(ROOT, STORED));
        expect(await pendingAfter(writing)).toBe(true);
        expect(asksAtUpsert).toEqual([]);

        release();
        await withinGuard(Promise.all([reading, writing]));
        // The engine write came after all STORED signature asks (and the staging's own asks, one per card).
        expect(asksAtUpsert).toEqual([STORED * 2]);
        expect(internals(index).churn).toBe(0);
        expect(await index.size()).toBe(STORED);
    });

    it('regression: a load that fails inside an exclusive section clears `mutating` and is not cached — later sections, reads and the lens run', async () => {
        const files = await storedFiles();
        let failSignatures = false;
        const pause = async (): Promise<void> => {
            if (!failSignatures) return;
            failSignatures = false;
            throw new Error('signature pause failed');
        };
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle(), pause });
        expect(await index.size()).toBe(STORED);

        // The failing commit drops the engine; the section queued behind it reloads, and that load fails.
        failCommitAndRollback(() => { failSignatures = true; });
        const dropped = index.upsertGraph(fileGraph(ROOT, 5, 500));
        const queued = index.upsertGraph(fileGraph(ROOT, 5, 600));
        expect(((await dropped.catch((e: unknown) => e)) as Error).message).toBe('engine down');
        expect(((await queued.catch((e: unknown) => e)) as Error).message).toBe('signature pause failed');
        vi.restoreAllMocks();
        expect(internals(index).mutating).toBe(false);
        expect(internals(index).index).toBeUndefined();

        // The next use loads again (the failure was not cached), and the lens caches once more (not mutating).
        expect(await withinGuard(index.size())).toBe(STORED);
        const similarPairs = vi.spyOn(engineProto, 'similarPairs');
        index.nearDuplicates();
        index.nearDuplicates();
        expect(similarPairs).toHaveBeenCalledTimes(1);
        await withinGuard(index.upsertGraph(fileGraph(ROOT, 5, 600)));
        expect(await index.size()).toBe(STORED + 5);
        expect(internals(index).mutating).toBe(false);
    });

    it('regression: a reload while the seed runs asks for ONE more seed after it — never two at once — and a seed re-entering the read gate and the exclusive chain completes', async () => {
        const files = await storedFiles();
        const firstSeed = deferred();
        const finished = [deferred(), deferred()];
        let runs = 0;
        let running = 0;
        let mostAtOnce = 0;
        const errors: unknown[] = [];
        const index = createHostKnowledgeIndex({
            rootId: ROOT, path: PATH, files, idle: manualIdle(), onError: (e) => errors.push(e),
            seed: async (ix) => {
                const run = runs++;
                mostAtOnce = Math.max(mostAtOnce, ++running);
                try {
                    if (run === 0) await firstSeed.promise;
                    // Re-enters the index: a read through the gate, then a commit on the exclusive chain.
                    await ix.search('file1');
                    await ix.commitGraphs([{ graph: fileGraph(ROOT, 2, 300) }]);
                } finally {
                    running--;
                    finished[run]?.resolve();
                }
            },
        });
        expect(await withinGuard(index.size())).toBe(STORED);
        expect(runs).toBe(1);

        failCommitAndRollback();
        expect(((await index.upsertGraph(fileGraph(ROOT, 5, 500)).catch((e: unknown) => e)) as Error).message).toBe('engine down');
        vi.restoreAllMocks();
        // The reload asks for the seed while the first still runs: no second one starts beside it.
        expect(await withinGuard(index.size())).toBe(STORED);
        expect(runs).toBe(1);

        firstSeed.resolve();
        await withinGuard(finished[0]!.promise);
        await withinGuard(finished[1]!.promise);
        expect(runs).toBe(2);
        expect(mostAtOnce).toBe(1);
        expect(running).toBe(0);
        expect(await withinGuard(index.size())).toBe(STORED + 2);
        expect(errors).toEqual([]);
    });
    it('regression: a read parked at the gate while a commit and its rollback fail inside it observes the reloaded last good revision after the release', async () => {
        const files = await storedFiles();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle() });
        const digest = await index.digest();
        expect(await index.size()).toBe(STORED);
        const reads = files.reads.length;
        const inside = deferred();
        const release = deferred();
        // The commit's first slice is written into the engine, then it parks INSIDE the write gate before failing.
        failCommitAndRollback(async () => {
            inside.resolve();
            await release.promise;
        });

        const writing = index.upsertGraph(fileGraph(ROOT, 5, 500)).catch((e: unknown) => e);
        await withinGuard(inside.promise);
        // The engine is still live (the drop has not happened): these reads park at the gate, behind the half write.
        expect(internals(index).index).toBeDefined();
        const sized = index.size();
        const digested = index.digest();
        expect(await pendingAfter(sized)).toBe(true);
        expect(await pendingAfter(digested)).toBe(true);

        release.resolve();
        const failure = (await withinGuard(writing)) as Error;
        expect(failure.message).toBe('engine down');
        expect((failure.cause as Error).message).toBe('restore failed');
        // Released after the drop: the parked reads reload the persisted revision (one shared load), never the half write.
        expect(await withinGuard(sized)).toBe(STORED);
        expect(await withinGuard(digested)).toBe(digest);
        expect(files.reads.length).toBe(reads + 1);
        vi.restoreAllMocks();
        expect(await index.size()).toBe(STORED);
    });
});
