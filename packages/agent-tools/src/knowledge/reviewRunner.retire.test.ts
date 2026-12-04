/**
 * AE-G077 Phase 2 through the shared review runner: the plan's `removed` is every path the store holds keys for that the fresh listing
 * lacks (fed from the store by key, minus the sources the analysis manifest names), the review retires them from the store, and the
 * host's knowledge index forgets their cards through the SAME port that fed it (`ReviewIndexPort.removeSources`).
 */

import { describe, expect, it, vi } from 'vitest';
import { srcRef, type KnowledgeStore, type NodeRef, type StoredFact, type StoredRelation } from '@seanhogg/builderforce-memory/knowledge';
import { analysisManifestKey, planKnowledgeReviewDetail, reviewIndexPort, runKnowledgeReview, type ReviewIndexPort } from './reviewRunner.js';
import { ports } from './reviewRunner.fixtures.test-util.js';

const ROOT = 'docs';
const GONE = 'bf-clean/notes/old.md';
const fact = (key: string, ...paths: string[]): StoredFact => ({ key, content: key, source: 'test', importance: 1, origin: 'model', fileAnchors: paths.map((path) => ({ path })) });
const rel = (from: NodeRef, to: NodeRef): StoredRelation => ({ from, to, kind: 'about', weight: 1, origin: 'model', sourceHash: 'h' });

async function withStrays() {
    const p = ports();
    await p.store.write({
        scope: { rootId: ROOT, title: 'docs', packs: [] },
        facts: [fact('claim:gone', GONE), fact('claim:live', 'lease.md')],
        relations: [rel(srcRef(ROOT, GONE), 'fact:claim:gone'), rel(srcRef(ROOT, 'lease.md'), 'fact:claim:live')],
    });
    return p;
}

describe('planKnowledgeReviewDetail: retire on listing', () => {
    it('regression: keys of a path not in the listing end up in `removed`; a source the analysis manifest names does not', async () => {
        const p = await withStrays();
        await p.store.write({ scope: { rootId: ROOT, title: 'docs', packs: [] }, facts: [], relations: [rel(srcRef(ROOT, 'out/coverage.json'), 'fact:claim:live')] });
        await p.manifest.set(analysisManifestKey(ROOT), [{ id: srcRef(ROOT, 'out/coverage.json'), hash: 'a1' }]);
        const detail = await planKnowledgeReviewDetail(p);
        expect(detail.plan.removed).toEqual([GONE]);
    });

    it('a store without sourcePaths leaves `removed` the manifest diff alone', async () => {
        const p = await withStrays();
        const local = p.store;
        const store: KnowledgeStore = {
            scopes: () => local.scopes(), facts: (s) => local.facts(s), relations: (s) => local.relations(s),
            write: (b) => local.write(b), markStale: (s, ref, hash) => local.markStale(s, ref, hash),
        };
        expect((await planKnowledgeReviewDetail({ ...p, store })).plan.removed).toEqual([]);
    });
});

describe('runKnowledgeReview: retire on listing', () => {
    it('regression: the review retires a deleted folder\'s keys from the store and its cards from the index port', async () => {
        const p = await withStrays();
        const removeSources = vi.fn(async (_refs: readonly string[]) => undefined);
        const index: ReviewIndexPort = { upsertFromGraph: async () => undefined, discardProvisional: async () => undefined, removeSources };
        const plan = await planKnowledgeReviewDetail(p);
        await runKnowledgeReview({ ...p, index }, { plan });

        expect(await p.store.sourcePaths!({ rootId: ROOT })).not.toContain(GONE);
        expect((await p.store.facts({ rootId: ROOT })).map((f) => f.key)).not.toContain('claim:gone');
        expect((await p.store.relations({ rootId: ROOT })).some((r) => r.from === srcRef(ROOT, GONE))).toBe(false);
        expect(removeSources).toHaveBeenCalledTimes(1);
        expect(removeSources).toHaveBeenCalledWith([srcRef(ROOT, GONE)]);
    });

    it('regression: a one-pass run with NO plan retires the strays, but keeps a source the analysis manifest names', async () => {
        const p = await withStrays();
        await p.store.write({ scope: { rootId: ROOT, title: 'docs', packs: [] }, facts: [], relations: [rel(srcRef(ROOT, 'out/coverage.json'), 'fact:claim:live')] });
        await p.manifest.set(analysisManifestKey(ROOT), [{ id: srcRef(ROOT, 'out/coverage.json'), hash: 'a1' }]);
        await runKnowledgeReview(p, {});
        const paths = await p.store.sourcePaths!({ rootId: ROOT });
        expect(paths).not.toContain(GONE);
        expect(paths).toContain('out/coverage.json');
    });

    it('regression: an UNPLANNED run drops the cards of the paths memory retired (report.retiredPaths), keeping the analyzers\' recorded source', async () => {
        const p = await withStrays();
        await p.store.write({ scope: { rootId: ROOT, title: 'docs', packs: [] }, facts: [], relations: [rel(srcRef(ROOT, 'out/coverage.json'), 'fact:claim:live')] });
        await p.manifest.set(analysisManifestKey(ROOT), [{ id: srcRef(ROOT, 'out/coverage.json'), hash: 'a1' }]);
        const removeSources = vi.fn(async (_refs: readonly string[]) => undefined);
        const index: ReviewIndexPort = { upsertFromGraph: async () => undefined, discardProvisional: async () => undefined, removeSources };
        await runKnowledgeReview({ ...p, index }, {});
        expect(removeSources).toHaveBeenCalledTimes(1);
        expect(removeSources).toHaveBeenCalledWith([srcRef(ROOT, GONE)]);
    });

    it('regression: the index port\'s removeSources is not called (and the index not opened) when the index is closed', async () => {
        const removeSources = vi.fn();
        const open = vi.fn(async () => ({ upsertFromGraph: async () => undefined, discardProvisional: async () => undefined, removeSources }));
        const closed = reviewIndexPort(open, () => false);
        await closed.removeSources!([srcRef(ROOT, GONE)]);
        expect(open).not.toHaveBeenCalled();
        expect(removeSources).not.toHaveBeenCalled();
        const opened = reviewIndexPort(open, () => true);
        await opened.removeSources!([srcRef(ROOT, GONE)]);
        expect(removeSources).toHaveBeenCalledWith([srcRef(ROOT, GONE)]);
    });

    it('regression: a review through a closed index retires from the store but never opens the index', async () => {
        const p = await withStrays();
        const removeSources = vi.fn();
        const open = vi.fn(async () => ({ upsertFromGraph: async () => undefined, discardProvisional: async () => undefined, removeSources }));
        const plan = await planKnowledgeReviewDetail(p);
        await runKnowledgeReview({ ...p, index: { ...reviewIndexPort(open, () => false), upsertFromGraph: async () => undefined } }, { plan });
        expect(await p.store.sourcePaths!({ rootId: ROOT })).not.toContain(GONE);
        expect(removeSources).not.toHaveBeenCalled();
    });

    it('a failing index removal is reported, never a failed review', async () => {
        const p = await withStrays();
        const onIndexError = vi.fn();
        const index: ReviewIndexPort = {
            upsertFromGraph: async () => undefined, discardProvisional: async () => undefined,
            removeSources: async () => { throw new Error('index down'); },
        };
        const plan = await planKnowledgeReviewDetail(p);
        const report = await runKnowledgeReview({ ...p, index, onIndexError }, { plan });
        expect(report.aborted).toBe(false);
        expect(onIndexError).toHaveBeenCalledTimes(1);
    });

    it('nothing is removed from the index when the review retired nothing', async () => {
        const p = ports();
        const removeSources = vi.fn(async (_refs: readonly string[]) => undefined);
        const plan = await planKnowledgeReviewDetail(p);
        await runKnowledgeReview({ ...p, index: { upsertFromGraph: async () => undefined, discardProvisional: async () => undefined, removeSources } }, { plan });
        expect(removeSources).not.toHaveBeenCalled();
    });
});

describe('reviewIndexPort', () => {
    it('forwards removeSources to a host index that has it, and tolerates one that does not', async () => {
        const removed: string[][] = [];
        const full = reviewIndexPort(async () => ({ upsertFromGraph: async () => undefined, discardProvisional: async () => undefined, removeSources: (refs) => { removed.push([...refs]); } }));
        await full.removeSources!(['src:r::a.md']);
        expect(removed).toEqual([['src:r::a.md']]);
        const bare = reviewIndexPort(async () => ({ upsertFromGraph: async () => undefined, discardProvisional: async () => undefined }));
        await expect(bare.removeSources!(['src:r::a.md'])).resolves.toBeUndefined();
    });
});
