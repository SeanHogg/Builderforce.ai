import { bucketEmbedder } from './testkit.test-util.js';
import { expect, it, vi } from 'vitest';
import { createKnowledgeIndex } from '@seanhogg/builderforce-memory/knowledge';
import { digestInSlices, loadInSlices, serializeInSlices, similarPairsInSlices, takeTerms } from './engineSlices.js';

it('regression: the published memory engine pauses and preserves data across an index handoff', async () => {
    const budget = { due: () => true, pause: vi.fn(async () => undefined) };
    const embedder = bucketEmbedder();
    const live = createKnowledgeIndex({ embedder });
    await live.upsert(Array.from({ length: 80 }, (_, i) => ({ id: String(i), text: 'document ' + i })));
    await live.compact(budget);
    const before = await live.search('document 37', { k: 3 });
    const bytes = await serializeInSlices(live, budget);
    const next = await loadInSlices(bytes, embedder, budget);
    takeTerms(next, live);
    expect(await next.search('document 37', { k: 3 })).toEqual(before);
    expect(await digestInSlices(next, budget)).toBe(live.digest());
    const opts = { minSimilarity: 0.9, maxPairs: 3 };
    expect(live.similarPairs(opts)).toHaveLength(3);
    expect(await similarPairsInSlices(next, opts, budget)).toEqual(live.similarPairs(opts));
    expect(budget.pause).toHaveBeenCalled();
});
