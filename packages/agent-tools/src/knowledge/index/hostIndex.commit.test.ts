/**
 * MEM-09: the host index's ONE write path (`hostIndexCommit.ts`) as its graph upserts use it — a review's graph write is one
 * revision, and its cards are staged outside the read gate, so reads are not held while they are built.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKnowledgeIndex, srcRef, toCards, type IndexDoc, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { UPSERT_SLICE } from './cooperativeUpsert.js';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { knowledgeIndexPath } from './persistence.js';
import { seedCodeCards } from './seedCode.js';
import { failCommitAndRollback, manualIdle, memoryFiles, WORKSPACE_FILES } from './testkit.test-util.js';

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);

function graphOf(n: number, from = 0): KnowledgeGraph {
    const refs = Array.from({ length: n }, (_, i) => srcRef(ROOT, `src/mod${(i + from) % 7}/file${i + from}.ts`));
    return {
        scope: { rootId: ROOT, packs: ['code'], digest: 'd' },
        nodes: refs.map((ref, i) => ({ ref, kind: 'file', label: `file${i + from}.ts`, pack: 'code', importance: 0.5, origin: 'extracted' })),
        edges: [], findings: [], stats: { sources: n, nodes: n, stale: 0, truncated: false },
    } as never;
}

type Engine = { upsert(docs: IndexDoc[]): Promise<void> };
const engineProto = Object.getPrototypeOf(createKnowledgeIndex()) as Engine;

afterEach(() => {
    vi.restoreAllMocks();
});

describe('host knowledge index — one write path (MEM-09)', () => {
    it('regression: a review\'s graph write failing between slices leaves the previous revision — no row of the first slice, no idle pass asked — and a retry equals a clean build', async () => {
        const idle = manualIdle();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files: memoryFiles(), idle, pause: async () => {} });
        const base = graphOf(20);
        await index.upsertFromGraph(base);
        await idle.run();
        const before = { digest: await index.digest(), size: await index.size(), recall: await index.recall('file3') };

        const big = graphOf(UPSERT_SLICE + 40, 1000);
        const original = engineProto.upsert;
        const slices: IndexDoc[][] = [];
        vi.spyOn(engineProto, 'upsert').mockImplementation(async function (this: Engine, docs: IndexDoc[]) {
            slices.push(docs);
            if (slices.length === 2) throw new Error('engine down');
            return original.call(this, docs);
        });
        await expect(index.upsertFromGraph(big)).rejects.toThrow('engine down');
        vi.restoreAllMocks();
        // The first slice was in the engine before the second failed.
        expect(slices[0]).toHaveLength(UPSERT_SLICE);
        expect(idle.pending()).toBe(false);

        expect(await index.digest()).toBe(before.digest);
        expect(await index.size()).toBe(before.size);
        expect(await index.recall('file3')).toEqual(before.recall);
        for (const doc of slices[0]!.slice(0, 5)) expect((await index.search(doc.id)).map((h) => h.id)).not.toContain(doc.id);

        await index.upsertFromGraph(big);
        const clean = createKnowledgeIndex();
        await clean.upsert([...toCards(base), ...toCards(big)]);
        expect(await index.digest()).toBe(clean.digest());
        expect(await index.size()).toBe(clean.size());
    });

    it('regression: after a load from disk, re-seeding the unchanged tree copies no index (no serialize) and leaves the digest as it was', async () => {
        const files = memoryFiles();
        const first = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle() });
        await seedCodeCards(first, WORKSPACE_FILES);
        await first.flush();

        // A new session: the stored index is loaded, and this session has written nothing yet.
        const second = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle() });
        const digest = await second.digest();
        expect(await second.size()).toBeGreaterThan(0);
        const serialize = vi.spyOn(engineProto as Engine & { serialize(): Uint8Array }, 'serialize');
        await seedCodeCards(second, WORKSPACE_FILES);
        expect(serialize).not.toHaveBeenCalled();
        expect(await second.digest()).toBe(digest);
    });

    it('regression: after a load from disk, re-upserting unchanged cards adds no churn, and one changed card adds one', async () => {
        const files = memoryFiles();
        const first = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle() });
        await first.upsertGraph(graphOf(20));
        await first.flush();

        const second = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle() });
        const churn = () => (second as unknown as { churn: number }).churn;
        expect(await second.size()).toBe(20);
        await second.upsertGraph(graphOf(20));
        expect(churn()).toBe(0);

        const base = graphOf(20);
        const changed: KnowledgeGraph = { ...base, nodes: base.nodes.map((n, i) => (i === 4 ? { ...n, partition: 'moved' } : n)) };
        await second.upsertGraph(changed);
        expect(churn()).toBe(1);
    });

    it('regression: a recall issued while a graph upsert is still staging its cards resolves before the commit, on the revision before it', async () => {
        let armed = false;
        let parked!: () => void;
        const isParked = new Promise<void>((resolve) => { parked = resolve; });
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        // The first yield once armed is in the card build (staging asks after every card; the commit only between slices).
        const index = createHostKnowledgeIndex({
            rootId: ROOT, path: PATH, files: memoryFiles(), idle: manualIdle(),
            pause: async () => {
                if (!armed) return;
                armed = false;
                parked();
                await gate;
            },
        });
        await index.upsertFromGraph(graphOf(20));
        const before = await index.recall('file3');
        const upsert = vi.spyOn(engineProto, 'upsert');

        armed = true;
        const writing = index.upsertGraph(graphOf(30, 100));
        await isParked;
        const held = new Promise<'held'>((resolve) => setTimeout(() => resolve('held'), 1_000));
        expect(await Promise.race([index.recall('file3'), held])).toEqual(before);
        // Still staging: nothing has reached the engine.
        expect(upsert).not.toHaveBeenCalled();

        release();
        await writing;
        expect(upsert).toHaveBeenCalled();
        expect(await index.size()).toBe(50);
    });

    it('regression: loading a stored index of N cards records their signatures through the injected pause (it yields per card)', async () => {
        const files = memoryFiles();
        const first = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle() });
        await first.upsertGraph(graphOf(25));
        await first.flush();

        const pause = vi.fn(async () => {});
        const second = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle(), pause });
        expect(await second.size()).toBe(25);
        expect(pause).toHaveBeenCalledTimes(25);
    });

    it('regression: an edge-only graph committed alone links its nodes for recall expansion without writing a card or moving the digest', async () => {
        const index = createHostKnowledgeIndex({ rootId: ROOT, idle: manualIdle() });
        const a = srcRef(ROOT, 'a.ts');
        const b = srcRef(ROOT, 'b.ts');
        const scope = { rootId: ROOT, packs: ['code'], digest: 'd' };
        await index.upsertGraph({
            scope, edges: [], findings: [], stats: { sources: 2, nodes: 2, stale: 0, truncated: false },
            nodes: [a, b].map((ref) => ({ ref, kind: 'file', label: ref.slice(ref.lastIndexOf(':') + 1), pack: 'code', importance: 0.5, origin: 'extracted' })),
        } as never);
        expect((await index.recall('a.ts', { k: 1 })).hits.map((h) => [h.id, !!h.expanded])).toEqual([[a, false]]);
        const digest = await index.digest();
        const upsert = vi.spyOn(engineProto, 'upsert');

        await index.upsertGraph({
            scope, nodes: [], findings: [], stats: { sources: 0, nodes: 0, stale: 0, truncated: false },
            edges: [{ from: a, to: b, kind: 'references', weight: 1, origin: 'extracted' }],
        } as never);
        expect(upsert).not.toHaveBeenCalled();
        expect(await index.digest()).toBe(digest);
        expect(await index.size()).toBe(2);
        expect((await index.recall('a.ts', { k: 1 })).hits.map((h) => [h.id, !!h.expanded])).toEqual([[a, false], [b, true]]);
    });

    it('regression: a commit whose rollback fails too drops the live engine; the next read reloads the persisted revision and nothing of the half write is saved', async () => {
        const files = memoryFiles();
        const idle = manualIdle();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle });
        await index.upsertGraph(graphOf(20));
        await index.flush();
        const digest = await index.digest();
        const writes = files.writes.length;
        const reads = files.reads.length;

        failCommitAndRollback();
        const failure = await index.upsertGraph(graphOf(10, 500)).catch((e: unknown) => e);
        vi.restoreAllMocks();
        expect((failure as Error).message).toBe('engine down');
        expect(((failure as Error).cause as Error).message).toBe('restore failed');
        expect((index as unknown as { index: unknown }).index).toBeUndefined();

        // The next read loads the stored revision again: the half write is gone.
        expect(await index.size()).toBe(20);
        expect(await index.digest()).toBe(digest);
        expect(files.reads.length).toBeGreaterThan(reads);
        await idle.run();
        await index.flush();
        expect(files.writes.length).toBe(writes);
    });
});
