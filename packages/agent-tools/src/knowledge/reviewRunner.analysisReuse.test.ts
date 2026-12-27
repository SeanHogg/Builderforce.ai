import { describe, expect, it, vi } from 'vitest';
import { runKnowledgeReview } from './reviewRunner.js';
import { ports } from './reviewRunner.fixtures.test-util.js';
import { readIndexedIdentity, saveIndexedIdentity } from './indexedRecord.js';
import { systemsManifestKey } from './systemsRecord.js';

/** Ports whose analyzers, index and stored-graph build count their calls. */
function counted() {
    const analyse = vi.fn(async () => []);
    const upsertFromGraph = vi.fn(async () => undefined);
    const discardProvisional = vi.fn(async () => undefined);
    // A real (empty-ish) stored graph: the host's record is written only when the index was fed a graph.
    const storedGraph = vi.fn(async () => ({ nodes: [], edges: [] }) as never);
    const p = { ...ports(), analyzers: { analyse }, index: { upsertFromGraph, discardProvisional }, storedGraph };
    return { p, analyse, upsertFromGraph, discardProvisional, storedGraph };
}

describe('regression: a review that reused the analysis rebuilds nothing (AE-G077 Phase 3)', () => {
    it('regression: the review of an unchanged tree runs no analyzer and, once the host finished its work under that identity, builds no graph and feeds no index', async () => {
        const { p, analyse, upsertFromGraph, storedGraph } = counted();
        const first = await runKnowledgeReview(p);
        expect(first.analysisReused).toBeUndefined();
        expect(analyse).toHaveBeenCalledTimes(1);
        expect(storedGraph).toHaveBeenCalledTimes(1);
        expect(upsertFromGraph).toHaveBeenCalledTimes(1);
        // The host record now names the identity the first review stamped.
        expect(await readIndexedIdentity(p.manifest, p.source.rootId)).toBe(first.analysisIdentity);

        const second = await runKnowledgeReview(p);
        expect(second.analysisReused).toBe(true);
        expect(analyse).toHaveBeenCalledTimes(1);
        expect(storedGraph).toHaveBeenCalledTimes(1);
        expect(upsertFromGraph).toHaveBeenCalledTimes(1);
    });

    it('regression: a host that died after the review finished but before the index was fed saves no record, and the next reused review still runs recordSystems + indexReviewed', async () => {
        const { p, analyse, upsertFromGraph, storedGraph } = counted();
        const systemsWrites: string[] = [];
        const base = p.manifest;
        p.manifest = {
            get: (k) => base.get(k),
            set: (k, v) => { if (k === systemsManifestKey(p.source.rootId)) systemsWrites.push(k); return base.set(k, v); },
            delete: (k) => base.delete(k),
        };
        const onIndexError = vi.fn();
        upsertFromGraph.mockRejectedValueOnce(new Error('host died'));

        const first = await runKnowledgeReview({ ...p, onIndexError });
        expect(first.aborted).toBe(false);
        expect(onIndexError).toHaveBeenCalledTimes(1);
        expect(await readIndexedIdentity(p.manifest, p.source.rootId)).toBeUndefined();
        const systemsAfterFirst = systemsWrites.length;

        const second = await runKnowledgeReview({ ...p, onIndexError });
        expect(second.analysisReused).toBe(true);
        expect(analyse).toHaveBeenCalledTimes(1); // the analysis itself is still reused
        expect(storedGraph).toHaveBeenCalledTimes(2);
        expect(upsertFromGraph).toHaveBeenCalledTimes(2);
        expect(systemsWrites.length).toBeGreaterThan(systemsAfterFirst);
        expect(await readIndexedIdentity(p.manifest, p.source.rootId)).toBe(second.analysisIdentity);

        // Now the record matches: a third review rebuilds nothing.
        await runKnowledgeReview({ ...p, onIndexError });
        expect(upsertFromGraph).toHaveBeenCalledTimes(2);
    });

    it('regression: a record naming a DIFFERENT identity does not satisfy a reused review', async () => {
        const { p, upsertFromGraph } = counted();
        await runKnowledgeReview(p);
        await saveIndexedIdentity(p.manifest, p.source.rootId, 'some-older-identity');
        const second = await runKnowledgeReview(p);
        expect(second.analysisReused).toBe(true);
        expect(upsertFromGraph).toHaveBeenCalledTimes(2);
        expect(await readIndexedIdentity(p.manifest, p.source.rootId)).toBe(second.analysisIdentity);
    });

    it('keeps the systems record of the review that measured it', async () => {
        const { p } = counted();
        await runKnowledgeReview(p);
        const key = `knowledge:${p.source.rootId}:systems`;
        const recorded = await p.manifest.get(key);
        await runKnowledgeReview(p);
        expect(await p.manifest.get(key)).toEqual(recorded);
    });
});

describe('reviewIndexPort discard on an index that was never opened', () => {
    it('does not open it', async () => {
        const { reviewIndexPort } = await import('./reviewRunner.js');
        const open = vi.fn(async () => ({ upsertFromGraph: vi.fn(), discardProvisional: vi.fn() }));
        await reviewIndexPort(open, () => false).discardProvisional();
        expect(open).not.toHaveBeenCalled();
        await reviewIndexPort(open, () => true).discardProvisional();
        expect(open).toHaveBeenCalledTimes(1);
        await reviewIndexPort(open).discardProvisional(); // no isOpen: always opens, as before
        expect(open).toHaveBeenCalledTimes(2);
    });
});

it('regression: a review forwards file progress through root signals and manifest recording', async () => {
    const seen: number[] = [];
    await runKnowledgeReview({ ...ports(), analyzers: {
        async analyse(_root, _signal, progress) {
            progress?.({ done: 19, total: 42 });
            return [];
        },
    } }, { onProgress: p => { if (p.phase === 'analyse') seen.push(p.done); } });
    expect(seen).toContain(19);
});
