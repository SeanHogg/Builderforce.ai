import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKnowledgeIndex, srcRef, type EmbedderPort, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { knowledgeIndexPath } from './persistence.js';
import type { GateTimer } from './readGate.js';
import { bucketEmbedder, manualIdle, memoryFiles } from './testkit.test-util.js';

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

/** The bucket embedder, except that the first embed after `hold()` waits until the returned `release` (or forever). */
function holdableEmbedder() {
    const base = bucketEmbedder();
    let next: { entered: () => void; gate: Promise<void> } | undefined;
    const port: EmbedderPort = {
        fingerprint: base.fingerprint, dims: base.dims,
        async embed(texts) {
            const h = next;
            next = undefined;
            if (h) {
                h.entered();
                await h.gate;
            }
            return base.embed(texts);
        },
    };
    const hold = () => {
        let entered!: () => void;
        const isEntered = new Promise<void>((resolve) => { entered = resolve; });
        let release!: () => void;
        next = { entered, gate: new Promise<void>((resolve) => { release = resolve; }) };
        return { isEntered, release };
    };
    return { port, hold };
}

type Engine = { upsert(...a: unknown[]): Promise<void>; compact(): Promise<void>; search(...a: unknown[]): Promise<unknown> };
const engineProto = Object.getPrototypeOf(createKnowledgeIndex()) as Engine;
const twentyMs = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
    vi.restoreAllMocks();
});

describe('host knowledge index — read gate', () => {
    it('regression: a read that never settles holds an upsert only until the drain timeout, which is reported; later upserts and the idle pass are not stalled', async () => {
        const emb = holdableEmbedder();
        const errors: unknown[] = [];
        const timers: Array<() => void> = [];
        const timer: GateTimer = (fire) => {
            timers.push(fire);
            return () => {};
        };
        const index = createHostKnowledgeIndex({
            rootId: ROOT, path: PATH, files: memoryFiles(), idle: manualIdle(), pause: async () => {},
            embedder: async () => emb.port, onError: (e) => errors.push(e), readDrain: { drainTimeoutMs: 1_000, timer },
        });
        await index.upsertFromGraph(graphOf(30));
        await index.flush();
        expect((await index.recall('file3')).tiers).toContain('dense');

        // A search whose query embedding never returns.
        const { isEntered } = emb.hold();
        void index.search('file3');
        await isEntered;

        const upsert = vi.spyOn(engineProto, 'upsert');
        const writing = index.upsertGraph(graphOf(5, 100));
        await twentyMs();
        expect(upsert).not.toHaveBeenCalled();
        expect(timers).toHaveLength(1);

        timers[0]!();
        await writing;
        expect(upsert).toHaveBeenCalled();
        expect(errors).toHaveLength(1);
        expect(String(errors[0])).toMatch(/1 read\(s\) still running after 1000 ms; the write proceeds without them/);

        // The stuck read is abandoned: the next upsert and the idle pass run without another timeout.
        await index.upsertGraph(graphOf(5, 200));
        await index.flush();
        expect(timers).toHaveLength(1);
        expect(await index.size()).toBe(40);
    });

    it('regression: a read suspended mid-search when the idle pass compacts finishes on the state before the compaction; the compaction starts only after it', async () => {
        const emb = holdableEmbedder();
        const index = createHostKnowledgeIndex({
            rootId: ROOT, path: PATH, files: memoryFiles(), idle: manualIdle(), pause: async () => {},
            embedder: async () => emb.port,
        });
        await index.upsertFromGraph(graphOf(30));
        await index.flush();
        // Churn well over 10% since the last compaction: the next idle pass compacts.
        await index.upsertGraph(graphOf(20, 30));
        const q = 'mod3 file';
        const before = await index.search(q);

        // The read is over when the engine's search has answered (the gate counts it in flight until then); the caller's own
        // `.then` runs some microtasks later and is no witness of the ordering.
        let readSettled = false;
        const originalSearch = engineProto.search;
        vi.spyOn(engineProto, 'search').mockImplementation(async function (this: Engine, ...args: unknown[]) {
            const hits = await originalSearch.apply(this, args);
            readSettled = true;
            return hits;
        });
        const compactAfterRead: boolean[] = [];
        const original = engineProto.compact;
        const compact = vi.spyOn(engineProto, 'compact').mockImplementation(async function (this: Engine) {
            compactAfterRead.push(readSettled);
            return original.call(this);
        });
        const { isEntered, release } = emb.hold();
        const read = index.search(q);
        await isEntered;

        const idle = index.flush();
        await twentyMs();
        expect(compact).not.toHaveBeenCalled();

        release();
        expect(await read).toEqual(before);
        await idle;
        expect(compactAfterRead).toEqual([true]);
    });

    it('a remove waits for a read already running, so the read never meets a card removed mid-search', async () => {
        const emb = holdableEmbedder();
        const errors: unknown[] = [];
        const index = createHostKnowledgeIndex({
            rootId: ROOT, path: PATH, files: memoryFiles(), idle: manualIdle(), pause: async () => {},
            embedder: async () => emb.port, onError: (e) => errors.push(e),
        });
        await index.upsertFromGraph(graphOf(30));
        await index.flush();
        const q = 'mod3 file';
        const before = await index.search(q);

        const engineRemove = vi.spyOn(Object.getPrototypeOf(createKnowledgeIndex()) as { remove(ids: string[]): void }, 'remove');
        const { isEntered, release } = emb.hold();
        const read = index.search(q);
        await isEntered;
        index.remove(before.map((h) => h.id));
        await twentyMs();
        // No size() here: a read issued now queues behind the waiting remove, which waits for this search.
        expect(engineRemove).not.toHaveBeenCalled();

        release();
        expect(await read).toEqual(before);
        await index.flush();
        expect(await index.size()).toBe(30 - before.length);
        expect(errors).toEqual([]);
    });
});
