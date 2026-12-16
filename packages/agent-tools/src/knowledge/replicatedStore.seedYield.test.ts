/**
 * DEFER-G023: the read-through seed's per-hash loops hand the event loop back through the ONE time budget, so seeding thousands
 * of hashes is never one macrotask of the host. Each hash costs one `due()` clock read; a promise is awaited (`pause()`) only
 * when a slice has used its budget. The budget is injected (`budget`), and its clock too, so the test counts yields instead of
 * timing them.
 */

import { describe, expect, it, vi } from 'vitest';
import { localSnapshotStore, srcRef, type Extracted, type KnowledgeStore } from '@seanhogg/builderforce-memory/knowledge';
import { createReplicaQueue, memoryReplicaPersistence } from './replicaQueue.js';
import { replicatedKnowledgeStore } from './replicatedStore.js';
import { createTimeBudget, type TimeBudget } from './timeBudgetedYield.js';

const ROOT = 'docs';
// Each body is its own file's: bodies of ONE source would supersede each other, and the store evicts a body no source holds.
const extracted = (hash: string): Extracted => ({ sourceRef: srcRef(ROOT, `${hash}.md`), sourceHash: hash, nodes: [], edges: [], keys: [] });

function memoryLocal(): KnowledgeStore {
    let text: string | undefined;
    return localSnapshotStore({ read: async () => text, write: async (t) => { text = t; } });
}

/** A real budget whose `due` and `pause` are spied. */
const spiedBudget = (inner: TimeBudget) => ({
    due: vi.fn(() => inner.due()),
    pause: vi.fn(() => inner.pause()),
});

describe('replicatedKnowledgeStore seed: time budget', () => {
    it('regression: seeding N hashes reads the clock per hash but awaits a pause only per spent slice', async () => {
        const N = 40;
        const hashes = Array.from({ length: N }, (_, i) => `h${i}`);
        let clock = 0;
        const laps: number[] = [];
        // Every server read costs 5 ms of the fake clock; the budget is 20 ms, so a lap is taken about every 4 hashes.
        const readThrough = {
            preloadExtracted: vi.fn(async () => undefined),
            getExtracted: vi.fn(async (hash: string) => { clock += 5; return [extracted(hash)]; }),
        };
        const budget = spiedBudget(createTimeBudget({ budgetMs: 20, now: () => clock, yieldNow: async () => { laps.push(clock); } }));
        const store = replicatedKnowledgeStore({ local: memoryLocal(), replica: { readThrough }, queue: createReplicaQueue(memoryReplicaPersistence()), budget });

        await store.preloadExtracted!(hashes);

        // `due()` is asked once per hash in each loop (the missing check, then the seed).
        expect(budget.due).toHaveBeenCalledTimes(2 * N);
        // `pause()` only when due, and each one is a real lap: 40 hashes x 5 ms = 200 ms, so about 200 / 20 laps, never one per hash.
        expect(budget.pause).toHaveBeenCalledTimes(laps.length);
        expect(laps.length).toBeGreaterThanOrEqual(8);
        expect(laps.length).toBeLessThanOrEqual(10);
        // Every hash was still seeded.
        for (const h of hashes) expect(await store.getExtracted!(h)).toEqual([extracted(h)]);
    });

    it('regression: within one budget no promise is awaited per hash (pause is never called while not due)', async () => {
        const readThrough = { preloadExtracted: async () => undefined, getExtracted: async (hash: string) => [extracted(hash)] };
        const budget = spiedBudget(createTimeBudget({ budgetMs: 20, now: () => 0 }));
        const store = replicatedKnowledgeStore({ local: memoryLocal(), replica: { readThrough }, queue: createReplicaQueue(memoryReplicaPersistence()), budget });
        await store.preloadExtracted!(['a', 'b', 'c']);
        expect(budget.due).toHaveBeenCalledTimes(6);
        expect(budget.pause).not.toHaveBeenCalled();
    });

    it('regression: with nothing to seed (no read-through) the budget is never consulted', async () => {
        const budget = spiedBudget(createTimeBudget());
        const store = replicatedKnowledgeStore({ local: memoryLocal(), queue: createReplicaQueue(memoryReplicaPersistence()), budget });
        await store.preloadExtracted!(['h1', 'h2']);
        expect(budget.due).not.toHaveBeenCalled();
    });

    it('regression: a spent budget hands the event loop a REAL lap mid-seed (an immediate queued before the seed runs during it)', async () => {
        // Deterministic (no wall clock): a fake clock spends the budget, and the lap is the default one (`yieldToEventLoop`).
        let clock = 0;
        let seeding = true;
        let ranDuringSeed = false;
        const readThrough = {
            preloadExtracted: async () => undefined,
            getExtracted: async (hash: string) => { clock += 10; return [extracted(hash)]; },
        };
        const budget = createTimeBudget({ budgetMs: 20, now: () => clock });
        const store = replicatedKnowledgeStore({ local: memoryLocal(), replica: { readThrough }, queue: createReplicaQueue(memoryReplicaPersistence()), budget });
        setImmediate(() => { if (seeding) ranDuringSeed = true; });
        await store.preloadExtracted!(['d0', 'd1', 'd2', 'd3']);
        seeding = false;
        expect(ranDuringSeed).toBe(true);
    });
});
