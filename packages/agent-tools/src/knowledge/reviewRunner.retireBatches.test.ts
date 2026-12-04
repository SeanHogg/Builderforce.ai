import { describe, expect, it, vi } from 'vitest';
import { srcRef } from '@seanhogg/builderforce-memory/knowledge';
import { dropIndexedSources, RETIRE_BATCH_FILES } from './reviewRunner.js';

const portsOf = () => {
    const removeSources = vi.fn(async (_refs: readonly string[]) => undefined);
    return { removeSources, ports: { index: { removeSources } as never, onIndexError: vi.fn() } };
};

describe('dropIndexedSources', () => {
    it('regression: a mass removal (a folder that became its own root) reaches the index in bounded batches that together cover every path once', async () => {
        const { ports, removeSources } = portsOf();
        const removed = Array.from({ length: RETIRE_BATCH_FILES * 4 + 7 }, (_, i) => `Builderforce.ai/src/f${i}.ts`);
        await dropIndexedSources(ports, 'parent', removed);
        expect(removeSources.mock.calls.length).toBe(5);
        for (const [refs] of removeSources.mock.calls) expect(refs.length).toBeLessThanOrEqual(RETIRE_BATCH_FILES);
        expect(removeSources.mock.calls.flatMap(([refs]) => [...refs])).toEqual(removed.map((p) => srcRef('parent', p)));
    });

    it('regression: only the retiring root\'s own refs are removed: the nested root (another rootId) keeps its cards', async () => {
        const { ports, removeSources } = portsOf();
        await dropIndexedSources(ports, 'parent', ['pkg/a.ts', 'pkg/b.ts']);
        const refs = removeSources.mock.calls.flatMap(([r]) => [...r]);
        expect(refs).toEqual([srcRef('parent', 'pkg/a.ts'), srcRef('parent', 'pkg/b.ts')]);
    });

    it('regression: a failing batch is reported through onIndexError and the remaining batches still run', async () => {
        const { ports, removeSources } = portsOf();
        const failure = new Error('batch 2 failed');
        removeSources.mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure);
        const removed = Array.from({ length: RETIRE_BATCH_FILES * 3 }, (_, i) => `f${i}.ts`);
        await expect(dropIndexedSources(ports, 'parent', removed)).resolves.toBeUndefined();
        expect(removeSources).toHaveBeenCalledTimes(3);
        expect(ports.onIndexError).toHaveBeenCalledTimes(1);
        expect(ports.onIndexError).toHaveBeenCalledWith(failure);
        expect([...removeSources.mock.calls[2]![0]]).toEqual(removed.slice(RETIRE_BATCH_FILES * 2).map((p) => srcRef('parent', p)));
    });

    it('removes nothing, and calls nothing, for an empty list; a failing batch is reported and never thrown', async () => {
        const { ports, removeSources } = portsOf();
        await dropIndexedSources(ports, 'parent', []);
        expect(removeSources).not.toHaveBeenCalled();
        removeSources.mockRejectedValueOnce(new Error('boom'));
        await expect(dropIndexedSources(ports, 'parent', ['a.ts'])).resolves.toBeUndefined();
        expect(ports.onIndexError).toHaveBeenCalledTimes(1);
    });
});
