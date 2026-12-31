import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKnowledgeIndex, srcRef, toCards, type EmbedderPort, type IndexDoc, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { buildCards, UPSERT_SLICE, upsertBudget, upsertInSlices } from './cooperativeUpsert.js';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { knowledgeIndexPath } from './persistence.js';
import { bucketEmbedder, manualIdle, memoryFiles } from './testkit.test-util.js';

/** Memory's cooperative card build, real unless a test asks it to answer null (the "aborted" result no caller here can cause). */
const cardsNull = vi.hoisted(() => ({ on: false }));
vi.mock('@seanhogg/builderforce-memory/knowledge', async (importOriginal) => {
    const real = await importOriginal<typeof import('@seanhogg/builderforce-memory/knowledge')>();
    return {
        ...real,
        toCardsCooperative: (...args: Parameters<typeof real.toCardsCooperative>) => (cardsNull.on ? Promise.resolve(null) : real.toCardsCooperative(...args)),
    };
});

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);
/** Several slices' worth of cards, the last slice partial. */
const NODES = UPSERT_SLICE * 3 + 17;

function graphOf(n = NODES): KnowledgeGraph {
    const refs = Array.from({ length: n }, (_, i) => srcRef(ROOT, `src/mod${i % 7}/file${i}.ts`));
    return {
        scope: { rootId: ROOT, packs: ['code'], digest: 'd' },
        nodes: refs.map((ref, i) => ({ ref, kind: 'file', label: `file${i}.ts`, pack: 'code', importance: 0.5, origin: 'extracted' })),
        edges: refs.slice(1).map((ref, i) => ({ from: refs[i], to: ref, kind: 'references', weight: 1, origin: 'extracted' })),
        findings: [], stats: { sources: n, nodes: n, stale: 0, truncated: false },
    } as never;
}

function host(over: Partial<Parameters<typeof createHostKnowledgeIndex>[0]> = {}) {
    return createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files: memoryFiles(), idle: manualIdle(), ...over });
}

/** The engine's own class: a spy on its prototype sees every upsert the host index makes. */
type Engine = { upsert(docs: IndexDoc[]): Promise<void> };
const engineProto = Object.getPrototypeOf(createKnowledgeIndex()) as Engine;
/** The host's private records, read only to prove what it claims after a failure. */
const internals = (index: unknown) => index as { hashes: Map<string, string>; churn: number };

const QUERIES = ['file700.ts', 'file3', 'mod5', 'src/mod2/file9.ts'];

afterEach(() => {
    cardsNull.on = false;
    vi.restoreAllMocks();
});

describe('cooperativeUpsert helpers', () => {
    it('buildCards returns toCards(g) with the extra keys merged, and gives an injected yield a turn after every card', async () => {
        const g = graphOf(40);
        const first = toCards(g)[0]!;
        let pauses = 0;
        const cards = await buildCards(g, new Map([[first.id, ['extraKey', ...(first.keys ?? []).slice(0, 1)]]]), upsertBudget(async () => { pauses++; }));
        const expected = toCards(g).map((c) => (c.id === first.id ? { ...c, keys: [...new Set([...(c.keys ?? []), 'extraKey'])] } : c));
        expect(cards).toEqual(expected);
        expect(pauses).toBe(g.nodes.length);
    });

    it('buildCards says so when the card build answers null without a signal, rather than indexing nothing', async () => {
        cardsNull.on = true;
        await expect(buildCards(graphOf(3), undefined, upsertBudget(async () => {}))).rejects.toThrow(/toCardsCooperative returned no cards/);
    });

    it('regression: the production budget is not due until its slice elapses, so the card build awaits only per spent slice, never per card', async () => {
        let clock = 0;
        let yields = 0;
        const budget = upsertBudget(undefined, { budgetMs: 40, now: () => clock, yieldNow: async () => { yields++; } });
        expect(budget.due()).toBe(false);
        clock = 39;
        expect(budget.due()).toBe(false);
        // A whole graph built inside one slice: not one yield.
        expect(await buildCards(graphOf(60), undefined, budget)).toEqual(toCards(graphOf(60)));
        expect(yields).toBe(0);
        clock = 40;
        expect(budget.due()).toBe(true);
        await budget.pause();
        expect(yields).toBe(1);
        expect(budget.due()).toBe(false);
    });

    it('an injected bare pause is asked after every card: its budget is always due', () => {
        expect(upsertBudget(async () => {}).due()).toBe(true);
    });

    it('upsertInSlices writes every card in slices of UPSERT_SLICE, yielding only between slices', async () => {
        const docs: IndexDoc[] = Array.from({ length: UPSERT_SLICE * 2 + 1 }, (_, i) => ({ id: `d${i}`, text: `doc ${i}` }));
        const slices: number[] = [];
        let pauses = 0;
        await upsertInSlices({ async upsert(d) { slices.push(d.length); } }, docs, async () => { pauses++; });
        expect(slices).toEqual([UPSERT_SLICE, UPSERT_SLICE, 1]);
        expect(pauses).toBe(2);
    });
});

describe('host knowledge index — cooperative upsert (DEFER-G023)', () => {
    it('regression: commits that follow each other share one time slice, so a chain of short ones still gives the event loop a turn (/scan p99)', async () => {
        let clock = 1_000;
        vi.spyOn(Date, 'now').mockImplementation(() => clock);
        const index = host();
        await index.size();
        // Each engine write costs 30 ms of the shared 40 ms slice.
        const write = engineProto.upsert;
        vi.spyOn(engineProto, 'upsert').mockImplementation(async function (this: Engine, docs: IndexDoc[]) {
            clock += 30;
            return write.call(this, docs);
        });
        const laps = vi.spyOn(globalThis, 'setImmediate');
        await index.upsertGraph(graphOf(10));
        expect(laps).not.toHaveBeenCalled();
        await index.upsertGraph(graphOf(10));
        expect(laps).toHaveBeenCalledTimes(1);
        const direct = createKnowledgeIndex();
        await direct.upsert(toCards(graphOf(10)));
        expect(await index.digest()).toBe(direct.digest());
    });

    it('regression: a graph upserted in slices equals toCards + one direct engine upsert (digest, size, search), and yields while it works', async () => {
        const g = graphOf();
        let pauses = 0;
        const index = host({ pause: async () => { pauses++; } });
        await index.size();
        const upsert = vi.spyOn(engineProto, 'upsert');
        await index.upsertFromGraph(g);
        const cards = toCards(g);
        expect(upsert).toHaveBeenCalledTimes(Math.ceil(cards.length / UPSERT_SLICE));
        expect(upsert.mock.calls.length).toBeGreaterThan(1);
        // One turn after every card built, and one between every two slices written.
        expect(pauses).toBe(cards.length + Math.ceil(cards.length / UPSERT_SLICE) - 1);
        upsert.mockRestore();

        const direct = createKnowledgeIndex();
        await direct.upsert(cards);
        expect(await index.digest()).toBe(direct.digest());
        expect(await index.size()).toBe(direct.size());
        for (const q of QUERIES) expect(await index.search(q)).toEqual(await direct.search(q, { k: 10 }));
    });

    it('regression: search, recall, digest and size issued while an upsert is paused part-way resolve only after it completes, and see the whole index', async () => {
        const g = graphOf();
        const cards = toCards(g);
        const upsert = vi.spyOn(engineProto, 'upsert');
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let parked!: () => void;
        const isParked = new Promise<void>((resolve) => { parked = resolve; });
        let held = false;
        // Park at the first yield after the first slice is in the engine: the index is half-written there.
        const index = host({
            pause: async () => {
                if (held || upsert.mock.calls.length !== 1) return;
                held = true;
                parked();
                await gate;
            },
        });
        await index.size();
        const upserting = index.upsertFromGraph(g);
        await isParked;

        const settled: string[] = [];
        const search = index.search(QUERIES[0]!).finally(() => settled.push('search'));
        const recall = index.recall(QUERIES[1]!).finally(() => settled.push('recall'));
        const digest = index.digest().finally(() => settled.push('digest'));
        const size = index.size().finally(() => settled.push('size'));
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(settled).toEqual([]);
        expect(upsert).toHaveBeenCalledTimes(1);

        release();
        await upserting;
        expect(await size).toBe(cards.length);
        expect(await digest).toBe(await index.digest());
        expect(await search).toEqual(await index.search(QUERIES[0]!));
        expect(await recall).toEqual(await index.recall(QUERIES[1]!));
        upsert.mockRestore();
        const direct = createKnowledgeIndex();
        await direct.upsert(cards);
        expect(await digest).toBe(direct.digest());
    });

    it('regression: an engine failure in a later slice propagates and leaves the hashes not advanced, so the next upsert counts every card again', async () => {
        const g = graphOf();
        const cards = toCards(g);
        const index = host({ pause: async () => {} });
        await index.size();
        const original = engineProto.upsert;
        let calls = 0;
        vi.spyOn(engineProto, 'upsert').mockImplementation(async function (this: Engine, docs: IndexDoc[]) {
            if (++calls === 2) throw new Error('engine down');
            return original.call(this, docs);
        });
        await expect(index.upsertFromGraph(g)).rejects.toThrow('engine down');
        expect(internals(index).hashes.size).toBe(0);
        expect(internals(index).churn).toBe(0);
        // Reads are not held by the failed upsert, and the failed write left the previous revision (atomic commit, MEM-09).
        expect(await index.size()).toBe(0);

        vi.restoreAllMocks();
        await index.upsertFromGraph(g);
        expect(internals(index).hashes.size).toBe(cards.length);
        expect(internals(index).churn).toBe(cards.length);
        const direct = createKnowledgeIndex();
        await direct.upsert(cards);
        expect(await index.digest()).toBe(direct.digest());
    });

    it('regression: a read awaited inside an exclusive section (the idle pass asking for the warm embedder) completes: reads never queue on the mutex', async () => {
        const embedder = bucketEmbedder();
        let armed = false;
        let probe: Promise<string> | undefined;
        const index = host({
            pause: async () => {},
            embedder: async () => {
                if (armed) {
                    armed = false;
                    probe = index.digest();
                    await probe;
                }
                return embedder;
            },
        });
        await index.upsertFromGraph(graphOf(20));
        // The probe runs before the idle pass's write (the embedder is fetched outside it), so it sees this state, not the compacted one.
        const beforeIdle = await index.digest();
        armed = true;
        await index.flush();
        expect(probe).toBeDefined();
        expect(await probe).toBe(beforeIdle);
    });

    it('regression: a read already running when an upsert starts (suspended in its query embedding) finishes before the first slice is written, and sees the state before it', async () => {
        const base = bucketEmbedder();
        let hold: { entered: () => void; gate: Promise<void> } | undefined;
        // The bucket embedder, except that the first embed after `hold` is set waits for the test.
        const embedder: EmbedderPort = {
            fingerprint: base.fingerprint, dims: base.dims,
            async embed(texts) {
                const h = hold;
                hold = undefined;
                if (h) {
                    h.entered();
                    await h.gate;
                }
                return base.embed(texts);
            },
        };
        const index = host({ pause: async () => {}, embedder: async () => embedder });
        await index.upsertFromGraph(graphOf(40));
        await index.flush();
        const q = 'mod3 file';
        expect((await index.recall(q)).tiers).toContain('dense');
        const before = await index.search(q);

        let entered!: () => void;
        const isEntered = new Promise<void>((resolve) => { entered = resolve; });
        let release!: () => void;
        hold = { entered, gate: new Promise<void>((resolve) => { release = resolve; }) };
        let readSettled = false;
        const sliceAfterRead: boolean[] = [];
        const original = engineProto.upsert;
        const upsert = vi.spyOn(engineProto, 'upsert').mockImplementation(async function (this: Engine, docs: IndexDoc[]) {
            sliceAfterRead.push(readSettled);
            return original.call(this, docs);
        });
        const read = index.search(q).then((hits) => { readSettled = true; return hits; });
        await isEntered;

        const writing = index.upsertFromGraph(graphOf());
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(upsert).not.toHaveBeenCalled();

        release();
        expect(await read).toEqual(before);
        await writing;
        expect(sliceAfterRead).toHaveLength(Math.ceil(NODES / UPSERT_SLICE));
        expect(sliceAfterRead.every(Boolean)).toBe(true);
    });

    it('an empty graph makes no engine call and leaves the digest as it was', async () => {
        const index = host({ pause: async () => {} });
        await index.upsertFromGraph(graphOf(20));
        const digest = await index.digest();
        const upsert = vi.spyOn(engineProto, 'upsert');
        await index.upsertFromGraph(graphOf(0));
        await index.upsertGraph(graphOf(0));
        expect(upsert).not.toHaveBeenCalled();
        expect(await index.digest()).toBe(digest);
        expect(await index.size()).toBe(20);
    });

    it('two concurrent upserts through the host run one after the other: the second sees the first\'s hashes, so nothing is counted twice', async () => {
        const g = graphOf();
        const cards = toCards(g);
        // A real event-loop lap per turn, so two unserialised upserts would interleave.
        const index = host({ pause: () => new Promise<void>((resolve) => setImmediate(resolve)) });
        await index.size();
        await Promise.all([index.upsertFromGraph(g), index.upsertGraph(g)]);
        expect(internals(index).hashes.size).toBe(cards.length);
        expect(internals(index).churn).toBe(cards.length);
        const direct = createKnowledgeIndex();
        await direct.upsert(cards);
        expect(await index.digest()).toBe(direct.digest());
    });
});
