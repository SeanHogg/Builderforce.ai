import { expect, it, vi } from 'vitest';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { buildSeedGraph, seedCodeCards } from './seedCode.js';
import { manualIdle, WORKSPACE_FILES } from './testkit.test-util.js';

it('regression: a signal aborted while a chunk is being built never calls commitGraphs; the checkpoint stays the previous one and the index is unchanged', async () => {
    const index = createHostKnowledgeIndex({ rootId: 'repo', idle: manualIdle() });
    const previous = await seedCodeCards(index, WORKSPACE_FILES);
    const digest = await index.digest();
    const commit = vi.spyOn(index, 'commitGraphs');
    const controller = new AbortController();

    const result = await seedCodeCards(index, WORKSPACE_FILES.filter((f) => !f.path.includes('retry')), {
        previous, signal: controller.signal,
        build: async (chunk, signal) => {
            expect(signal).toBe(controller.signal);
            controller.abort();
            return buildSeedGraph(chunk);
        },
    });

    expect(commit).not.toHaveBeenCalled();
    expect(result).toEqual(previous);
    expect(await index.digest()).toBe(digest);
});
