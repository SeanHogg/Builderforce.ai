import { describe, expect, it, vi } from 'vitest';
import { createKnowledgeIndex, loadKnowledgeIndex, srcRef, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { StagedGraph } from './contract.js';
import { commitCards, stageCards, type CommitTarget } from './hostIndexCommit.js';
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

function targetOver(engine: LoadedIndex): CommitTarget & { live: LoadedIndex; reloads: number } {
    const t = {
        live: engine, reloads: 0, records: emptyRecords(),
        engine: () => t.live,
        reload: (bytes: Uint8Array) => { t.reloads++; t.live = loadKnowledgeIndex(bytes); },
    };
    return t;
}

async function commit(t: CommitTarget, batch: StagedGraph[], removeIds: string[] = [], pause = none): Promise<number> {
    return commitCards(t, await stageCards(batch, pause), removeIds, pause);
}

describe('cardSignature', () => {
    it('is the text hash for a card with no keys, and changes with the keys but not with their order or repeats', () => {
        expect(cardSignature({ id: 'a', text: 't', hash: 'h' })).toBe('h');
        const one = cardSignature({ id: 'a', text: 't', hash: 'h', keys: ['x', 'y'] });
        expect(one.startsWith('h#')).toBe(true);
        expect(cardSignature({ id: 'a', text: 't', hash: 'h', keys: ['y', 'x', 'x'] })).toBe(one);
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

    it('writes every staged graph and the removals, and counts the churn', async () => {
        const t = targetOver(createKnowledgeIndex());
        await commit(t, [{ graph: graphOf(['src/a/old.ts']) }]);
        const churn = await commit(t, [{ graph: graphOf(['src/a/one.ts']) }, { graph: graphOf(['src/b/two.ts']) }], [srcRef(ROOT, 'src/a/old.ts')]);
        expect(churn).toBe(3);
        expect(t.live.ids!().sort()).toEqual([srcRef(ROOT, 'src/a/one.ts'), srcRef(ROOT, 'src/b/two.ts')].sort());
        expect(t.records.hashes.has(srcRef(ROOT, 'src/a/old.ts'))).toBe(false);
    });

    it('regression: keeps no engine state for a batch that changes nothing in the engine, and a removal the engine never held adds no churn', async () => {
        const t = targetOver(createKnowledgeIndex());
        const batch = [{ graph: graphOf(['src/a/one.ts', 'src/b/two.ts']) }];
        await commit(t, batch);
        const serialize = vi.spyOn(t.live, 'serialize');
        expect(await commit(t, batch, [srcRef(ROOT, 'src/never/indexed.ts')])).toBe(0);
        expect(serialize).not.toHaveBeenCalled();
    });

    it('regression: an engine write failing at the second graph reloads the kept state and leaves the records untouched, so the first graph leaves no row', async () => {
        const t = targetOver(createKnowledgeIndex());
        await commit(t, [{ graph: graphOf(['src/a/base.ts']) }]);
        const digest = t.live.digest();
        const hashes = [...t.records.hashes];
        const meta = [...t.records.meta];
        const failing = t.live;
        const upsert = failing.upsert.bind(failing);
        let calls = 0;
        failing.upsert = async (docs) => {
            if (++calls === 2) throw new Error('engine write failed');
            return upsert(docs);
        };

        await expect(commit(t, [{ graph: graphOf(['src/a/one.ts']) }, { graph: graphOf(['src/b/two.ts']) }], [srcRef(ROOT, 'src/a/base.ts')]))
            .rejects.toThrow('engine write failed');
        expect(calls).toBe(2);
        expect(t.reloads).toBe(1);
        expect(t.live).not.toBe(failing);
        expect(t.live.digest()).toBe(digest);
        expect(t.live.has(srcRef(ROOT, 'src/a/one.ts'))).toBe(false);
        expect(t.live.has(srcRef(ROOT, 'src/a/base.ts'))).toBe(true);
        expect([...t.records.hashes]).toEqual(hashes);
        expect([...t.records.meta]).toEqual(meta);
    });

    it('records nothing until every engine write is in: a commit whose first graph was written and whose second failed leaves no record of the first', async () => {
        const t = targetOver(createKnowledgeIndex());
        const failing = t.live;
        const upsert = failing.upsert.bind(failing);
        let calls = 0;
        failing.upsert = async (docs) => {
            if (++calls === 2) throw new Error('engine write failed');
            return upsert(docs);
        };
        await expect(commit(t, [{ graph: graphOf(['src/a/one.ts']) }, { graph: graphOf(['src/b/two.ts']) }])).rejects.toThrow('engine write failed');
        expect(t.records.hashes.size).toBe(0);
        expect(t.records.meta.size).toBe(0);
        expect(t.live.size()).toBe(0);
    });

    it('regression: a batch that only changes a card\'s keys keeps the engine state, so a failure after the engine took the new keys restores the old ones', async () => {
        const t = targetOver(createKnowledgeIndex());
        const ref = srcRef(ROOT, 'src/a/one.ts');
        await commit(t, [{ graph: graphOf(['src/a/one.ts']), extraKeys: new Map([[ref, ['oldName']]]) }]);
        const digest = t.live.digest();
        const failing = t.live;
        const serialize = vi.spyOn(failing, 'serialize');
        const upsert = failing.upsert.bind(failing);
        failing.upsert = async (docs) => {
            await upsert(docs);
            throw new Error('failed after the keys were written');
        };

        await expect(commit(t, [{ graph: graphOf(['src/a/one.ts']), extraKeys: new Map([[ref, ['newName']]]) }])).rejects.toThrow('after the keys');
        expect(serialize).toHaveBeenCalledTimes(1);
        expect(t.reloads).toBe(1);
        expect(t.live.digest()).toBe(digest);
        expect((await t.live.search('oldName'))[0]?.id).toBe(ref);
        expect(await t.live.search('newName')).not.toContainEqual(expect.objectContaining({ id: ref, tier: 'exact' }));
    });

    it('a card build failing while staging writes nothing and keeps no state', async () => {
        const t = targetOver(createKnowledgeIndex());
        const serialize = vi.spyOn(t.live, 'serialize');
        // The injected yield is asked after every card built: failing it from the second ask on fails the staging.
        let asks = 0;
        const pause = async (): Promise<void> => { if (++asks >= 2) throw new Error('card build failed'); };
        const batch = [{ graph: graphOf(['src/a/x.ts', 'src/a/y.ts', 'src/a/z.ts']) }, { graph: graphOf(['src/b/x.ts', 'src/b/y.ts', 'src/b/z.ts']) }];
        await expect(commit(t, batch, [], pause)).rejects.toThrow('card build failed');
        expect(t.live.size()).toBe(0);
        expect(serialize).not.toHaveBeenCalled();
        expect(t.reloads).toBe(0);
    });
});
