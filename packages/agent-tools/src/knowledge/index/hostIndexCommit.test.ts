import { describe, expect, it, vi } from 'vitest';
import { createKnowledgeIndex, srcRef, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { StagedGraph } from './contract.js';
import { upsertBudget } from './cooperativeUpsert.js';
import { commitCards, rethrow, stageCards, type CommitTarget } from './hostIndexCommit.js';
import { cardSignature, type GraphRecords } from './hostIndexGraph.js';
import type { LoadedIndex } from './persistence.js';

const ROOT = 'repo';
const none = async (): Promise<void> => {};

function graphOf(paths: string[]): KnowledgeGraph {
    const nodes = paths.map((p) => ({ ref: srcRef(ROOT, p), kind: 'file', label: p.slice(p.lastIndexOf('/') + 1), pack: 'code', importance: 0.5, origin: 'extracted' }));
    return {
        scope: { rootId: ROOT, packs: ['code'], digest: 'd' },
        nodes, edges: [], findings: [],
        stats: { sources: nodes.length, nodes: nodes.length, stale: 0, truncated: false },
    } as never;
}

const emptyRecords = (): GraphRecords => ({ hashes: new Map(), meta: new Map(), adjacency: new Map() });

function targetOver(engine: LoadedIndex): CommitTarget & { live: LoadedIndex; discard: ReturnType<typeof vi.fn<() => void>> } {
    return { live: engine, records: emptyRecords(), engine: () => engine, discard: vi.fn<() => void>() };
}

async function commit(t: CommitTarget, batch: StagedGraph[], removeIds: string[] = [], pause = none): Promise<number> {
    return commitCards(t, await stageCards(batch, pause), removeIds, pause);
}

/** Fails the engine's `n`th upsert call (after running it when `after`). */
function failUpsert(engine: LoadedIndex, n: number, after = false): () => number {
    const upsert = engine.upsert.bind(engine);
    let calls = 0;
    engine.upsert = async (docs) => {
        if (++calls === n) {
            if (after) await upsert(docs);
            throw new Error('engine write failed');
        }
        return upsert(docs);
    };
    return () => calls;
}

describe('cardSignature', () => {
    it('is the text hash for a card with no keys, and changes with the keys but not with their order, repeats or case', () => {
        expect(cardSignature({ id: 'a', text: 't', hash: 'h' })).toBe('h');
        const one = cardSignature({ id: 'a', text: 't', hash: 'h', keys: ['x', 'y'] });
        expect(one.startsWith('h#')).toBe(true);
        expect(cardSignature({ id: 'a', text: 't', hash: 'h', keys: ['Y', 'x', 'x'] })).toBe(one);
        expect(cardSignature({ id: 'a', text: 't', hash: 'h', keys: ['x', 'z'] })).not.toBe(one);
    });
});

describe('stageCards / commitCards', () => {
    it('stageCards touches no engine: it only builds each graph\'s cards and their signatures', async () => {
        const staged = await stageCards([{ graph: graphOf(['src/a/one.ts']), extraKeys: new Map([[srcRef(ROOT, 'src/a/one.ts'), ['oneFn']]]) }], none);
        expect(staged).toHaveLength(1);
        expect(staged[0]!.cards.map((c) => c.id)).toEqual([srcRef(ROOT, 'src/a/one.ts')]);
        expect(staged[0]!.cards[0]!.keys).toContain('oneFn');
        expect(staged[0]!.signatures).toEqual(staged[0]!.cards.map(cardSignature));
    });

    it('regression: hashing the signatures counts against the running slice and gives a turn when it is spent', async () => {
        // A clock that moves 1 ms per look: 80 looks while the cards are built, so only the signing can pass the 100 ms slice.
        let clock = 0;
        const yieldNow = vi.fn(async () => {});
        const budget = upsertBudget(undefined, { budgetMs: 100, now: () => ++clock, yieldNow });
        const [staged] = await stageCards([{ graph: graphOf(Array.from({ length: 80 }, (_, i) => `src/a/f${i}.ts`)) }], budget);
        expect(yieldNow).toHaveBeenCalledTimes(1);
        expect(staged!.cards).toHaveLength(80);
        expect(staged!.signatures).toEqual(staged!.cards.map(cardSignature));
    });

    it('writes every staged graph and the removals, and counts the churn', async () => {
        const t = targetOver(createKnowledgeIndex());
        await commit(t, [{ graph: graphOf(['src/a/old.ts']) }]);
        const churn = await commit(t, [{ graph: graphOf(['src/a/one.ts']) }, { graph: graphOf(['src/b/two.ts']) }], [srcRef(ROOT, 'src/a/old.ts')]);
        expect(churn).toBe(3);
        expect(t.live.ids().sort()).toEqual([srcRef(ROOT, 'src/a/one.ts'), srcRef(ROOT, 'src/b/two.ts')].sort());
        expect(t.records.hashes.has(srcRef(ROOT, 'src/a/old.ts'))).toBe(false);
    });

    it('regression: a batch that changes nothing adds no churn, and a removal the engine never held adds none either', async () => {
        const t = targetOver(createKnowledgeIndex());
        const batch = [{ graph: graphOf(['src/a/one.ts', 'src/b/two.ts']) }];
        await commit(t, batch);
        expect(await commit(t, batch, [srcRef(ROOT, 'src/never/indexed.ts')])).toBe(0);
    });

    it('regression: an engine write failing at the second graph restores the journaled cards and leaves the records untouched, so the first graph leaves no row', async () => {
        const t = targetOver(createKnowledgeIndex());
        await commit(t, [{ graph: graphOf(['src/a/base.ts']) }]);
        const digest = t.live.digest();
        const hashes = [...t.records.hashes];
        const meta = [...t.records.meta];
        const calls = failUpsert(t.live, 2);

        await expect(commit(t, [{ graph: graphOf(['src/a/one.ts']) }, { graph: graphOf(['src/b/two.ts']) }], [srcRef(ROOT, 'src/a/base.ts')]))
            .rejects.toThrow('engine write failed');
        expect(calls()).toBe(2);
        expect(t.live.digest()).toBe(digest);
        expect(t.live.has(srcRef(ROOT, 'src/a/one.ts'))).toBe(false);
        expect(t.live.has(srcRef(ROOT, 'src/a/base.ts'))).toBe(true);
        expect([...t.records.hashes]).toEqual(hashes);
        expect([...t.records.meta]).toEqual(meta);
    });

    it('regression: a failed commit on a large index journals only the touched ids and never copies the index', async () => {
        const t = targetOver(createKnowledgeIndex());
        const paths = Array.from({ length: 1_200 }, (_, i) => `src/m${i % 9}/f${i}.ts`);
        await commit(t, [{ graph: graphOf(paths) }]);
        const digest = t.live.digest();
        const serialize = vi.spyOn(t.live, 'serialize');
        const journal = vi.spyOn(t.live, 'journal');
        failUpsert(t.live, 2, true);

        const touched = [srcRef(ROOT, paths[0]!), srcRef(ROOT, 'src/new/a.ts'), srcRef(ROOT, 'src/new/b.ts')];
        await expect(commit(t, [{ graph: graphOf([paths[0]!, 'src/new/a.ts']) }, { graph: graphOf(['src/new/b.ts']) }], [srcRef(ROOT, paths[1]!)]))
            .rejects.toThrow('engine write failed');
        expect(serialize).not.toHaveBeenCalled();
        expect(journal).toHaveBeenCalledTimes(1);
        expect([...journal.mock.calls[0]![0]].sort()).toEqual([...touched, srcRef(ROOT, paths[1]!)].sort());
        expect(t.live.digest()).toBe(digest);
        expect(t.live.size()).toBe(paths.length);
        expect(t.live.has(srcRef(ROOT, 'src/new/a.ts'))).toBe(false);
        expect(t.live.has(srcRef(ROOT, 'src/new/b.ts'))).toBe(false);
    });

    it('regression: a removal that throws (after removing) restores the engine and leaves the records at the previous revision', async () => {
        const t = targetOver(createKnowledgeIndex());
        await commit(t, [{ graph: graphOf(['src/a/base.ts', 'src/a/gone.ts']) }]);
        const digest = t.live.digest();
        const hashes = [...t.records.hashes];
        const remove = t.live.remove.bind(t.live);
        t.live.remove = (ids) => {
            remove(ids);
            throw new Error('remove failed');
        };
        await expect(commit(t, [{ graph: graphOf(['src/a/new.ts']) }], [srcRef(ROOT, 'src/a/gone.ts')])).rejects.toThrow('remove failed');
        expect(t.live.digest()).toBe(digest);
        expect(t.live.has(srcRef(ROOT, 'src/a/gone.ts'))).toBe(true);
        expect(t.live.has(srcRef(ROOT, 'src/a/new.ts'))).toBe(false);
        expect([...t.records.hashes]).toEqual(hashes);
    });

    it('a rollback that fails too rethrows the ORIGINAL error, with the rollback\'s as its cause', async () => {
        const t = targetOver(createKnowledgeIndex());
        failUpsert(t.live, 1);
        const undo = new Error('restore failed');
        t.live.restore = () => { throw undo; };
        const failure = await commit(t, [{ graph: graphOf(['src/a/one.ts']) }]).catch((e: unknown) => e);
        expect(failure).toBeInstanceOf(Error);
        expect((failure as Error).message).toBe('engine write failed');
        expect((failure as Error).cause).toBe(undo);
        // The engine holds a half revision: the target is told to drop it.
        expect(t.discard).toHaveBeenCalledTimes(1);
    });

    it('a failure the rollback undoes does not discard the target', async () => {
        const t = targetOver(createKnowledgeIndex());
        failUpsert(t.live, 1);
        await expect(commit(t, [{ graph: graphOf(['src/a/one.ts']) }])).rejects.toThrow('engine write failed');
        expect(t.discard).not.toHaveBeenCalled();
    });

    it('regression: a batch that stages no card and removes nothing touches no engine (no journal) and adds no churn', async () => {
        const t = targetOver(createKnowledgeIndex());
        const journal = vi.spyOn(t.live, 'journal');
        const upsert = vi.spyOn(t.live, 'upsert');
        expect(await commit(t, [{ graph: graphOf([]) }])).toBe(0);
        expect(journal).not.toHaveBeenCalled();
        expect(upsert).not.toHaveBeenCalled();
    });

    it('regression: an edge-only graph (no node, so no card) journals and writes nothing but records its edges exactly as when batched with a carded graph', async () => {
        const a = srcRef(ROOT, 'src/a/one.ts');
        const b = srcRef(ROOT, 'src/b/two.ts');
        const edgeOnly: KnowledgeGraph = { ...graphOf([]), edges: [{ from: a, to: b, kind: 'imports', weight: 1, origin: 'extracted' }] } as never;

        const alone = targetOver(createKnowledgeIndex());
        await commit(alone, [{ graph: graphOf(['src/a/one.ts', 'src/b/two.ts']) }]);
        const digest = alone.live.digest();
        const hashes = [...alone.records.hashes];
        const journal = vi.spyOn(alone.live, 'journal');
        const upsert = vi.spyOn(alone.live, 'upsert');
        expect(await commit(alone, [{ graph: edgeOnly }])).toBe(0);
        expect(journal).not.toHaveBeenCalled();
        expect(upsert).not.toHaveBeenCalled();
        expect(alone.live.digest()).toBe(digest);
        expect([...alone.records.hashes]).toEqual(hashes);
        expect(alone.records.adjacency.get(a)).toEqual([{ id: b, kind: 'imports', weight: 1 }]);
        expect(alone.records.adjacency.get(b)).toEqual([{ id: a, kind: 'imports', weight: 1 }]);

        const batched = targetOver(createKnowledgeIndex());
        await commit(batched, [{ graph: graphOf(['src/a/one.ts', 'src/b/two.ts']) }]);
        expect(await commit(batched, [{ graph: graphOf(['src/c/three.ts']) }, { graph: edgeOnly }])).toBe(1);
        expect(batched.records.adjacency.get(a)).toEqual(alone.records.adjacency.get(a));
        expect(batched.records.adjacency.get(b)).toEqual(alone.records.adjacency.get(b));
    });

    it('regression: a batch that only changes a card\'s keys is undone too: a failure after the engine took the new keys restores the old ones', async () => {
        const t = targetOver(createKnowledgeIndex());
        const ref = srcRef(ROOT, 'src/a/one.ts');
        await commit(t, [{ graph: graphOf(['src/a/one.ts']), extraKeys: new Map([[ref, ['oldName']]]) }]);
        const digest = t.live.digest();
        failUpsert(t.live, 1, true);

        await expect(commit(t, [{ graph: graphOf(['src/a/one.ts']), extraKeys: new Map([[ref, ['newName']]]) }])).rejects.toThrow('engine write failed');
        expect(t.live.digest()).toBe(digest);
        expect((await t.live.search('oldName'))[0]?.id).toBe(ref);
        expect(await t.live.search('newName')).not.toContainEqual(expect.objectContaining({ id: ref, tier: 'exact' }));
    });

    it('records nothing until every engine change is in: a commit whose first graph was written and whose second failed leaves no record of the first', async () => {
        const t = targetOver(createKnowledgeIndex());
        failUpsert(t.live, 2);
        await expect(commit(t, [{ graph: graphOf(['src/a/one.ts']) }, { graph: graphOf(['src/b/two.ts']) }])).rejects.toThrow('engine write failed');
        expect(t.records.hashes.size).toBe(0);
        expect(t.records.meta.size).toBe(0);
        expect(t.live.size()).toBe(0);
    });

    it('a card build failing while staging writes nothing and journals nothing', async () => {
        const t = targetOver(createKnowledgeIndex());
        const journal = vi.spyOn(t.live, 'journal');
        // The injected yield is asked after every card built: failing it from the second ask on fails the staging.
        let asks = 0;
        const pause = async (): Promise<void> => { if (++asks >= 2) throw new Error('card build failed'); };
        const batch = [{ graph: graphOf(['src/a/x.ts', 'src/a/y.ts', 'src/a/z.ts']) }, { graph: graphOf(['src/b/x.ts', 'src/b/y.ts', 'src/b/z.ts']) }];
        await expect(commit(t, batch, [], pause)).rejects.toThrow('card build failed');
        expect(t.live.size()).toBe(0);
        expect(journal).not.toHaveBeenCalled();
    });
});

describe('rethrow (a failed commit whose rollback failed too)', () => {
    const thrown = (failure: unknown, rollback: unknown): unknown => {
        try {
            rethrow(failure, rollback);
        } catch (e) {
            return e;
        }
        throw new Error('rethrow returned');
    };

    it('regression: a failure that already has a cause is wrapped, so the rollback\'s error is not lost', () => {
        const earlier = new Error('the embedder timed out');
        const failure = new Error('engine write failed', { cause: earlier });
        const undo = new Error('restore failed');
        const e = thrown(failure, undo) as Error;
        expect(e).not.toBe(failure);
        expect(e.message).toMatch(/engine write failed/);
        expect(e.cause).toEqual({ failure, rollback: undo });
        expect(failure.cause).toBe(earlier);
    });

    it('a frozen Error, or a failure that is not an Error, is wrapped too', () => {
        const undo = new Error('restore failed');
        const frozen = Object.freeze(new Error('frozen failure'));
        expect((thrown(frozen, undo) as Error).cause).toEqual({ failure: frozen, rollback: undo });
        const odd = thrown('a string', undo) as Error;
        expect(odd).toBeInstanceOf(Error);
        expect(odd.message).toMatch(/a string/);
        expect(odd.cause).toEqual({ failure: 'a string', rollback: undo });
    });
});
