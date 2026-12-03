import { describe, expect, it, vi } from 'vitest';
import { runKnowledgeReview } from './reviewRunner.js';
import { ports } from './reviewRunner.fixtures.test-util.js';

/** Ports whose analyzers, index and stored-graph build count their calls. */
function counted() {
    const analyse = vi.fn(async () => []);
    const upsertFromGraph = vi.fn(async () => undefined);
    const discardProvisional = vi.fn(async () => undefined);
    const storedGraph = vi.fn(async () => null);
    const p = { ...ports(), analyzers: { analyse }, index: { upsertFromGraph, discardProvisional }, storedGraph };
    return { p, analyse, upsertFromGraph, discardProvisional, storedGraph };
}

describe('regression: a review that reused the analysis rebuilds nothing (AE-G077 Phase 3)', () => {
    it('regression: the review of an unchanged tree runs no analyzer, builds no graph and feeds no index', async () => {
        const { p, analyse, upsertFromGraph, storedGraph } = counted();
        const first = await runKnowledgeReview(p);
        expect(first.analysisReused).toBeUndefined();
        expect(analyse).toHaveBeenCalledTimes(1);
        expect(storedGraph).toHaveBeenCalledTimes(1);
        expect(upsertFromGraph).toHaveBeenCalledTimes(1);

        const second = await runKnowledgeReview(p);
        expect(second.analysisReused).toBe(true);
        expect(analyse).toHaveBeenCalledTimes(1);
        expect(storedGraph).toHaveBeenCalledTimes(1);
        expect(upsertFromGraph).toHaveBeenCalledTimes(1);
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
