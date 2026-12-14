import { describe, expect, it, vi } from 'vitest';
import { localSnapshotStore, srcRef, type Extracted } from '@seanhogg/builderforce-memory/knowledge';
import { createReplicaQueue, memoryReplicaPersistence } from './replicaQueue.js';
import { replicatedKnowledgeStore, sameBody } from './replicatedStore.js';

const extracted = (hash: string): Extracted => ({ sourceRef: srcRef('docs', 'a.md'), sourceHash: hash, nodes: [], edges: [], keys: [] });

function spied() {
    let text: string | undefined;
    const local = localSnapshotStore({ read: async () => text, write: async (t) => { text = t; } });
    const put = vi.spyOn(local, 'putExtracted');
    const store = replicatedKnowledgeStore({ local, rootId: 'docs', replica: {}, queue: createReplicaQueue(memoryReplicaPersistence()) });
    return { store, put };
}

describe('replicatedKnowledgeStore.putExtracted: the unchanged body', () => {
    it('regression: re-putting an identical body never reaches the local store (its two canonical-JSON copies blocked the host loop ~18 ms a file)', async () => {
        const { store, put } = spied();
        await store.putExtracted!('h1', [extracted('h1')]);
        await store.putExtracted!('h1', [extracted('h1')]);
        await store.putExtracted!('h1', [extracted('h1')]);
        expect(put).toHaveBeenCalledTimes(1);
    });

    it('a changed body is still stored', async () => {
        const { store, put } = spied();
        await store.putExtracted!('h1', [extracted('h1')]);
        await store.putExtracted!('h1', [{ ...extracted('h1'), keys: [{ ref: srcRef('docs', 'a.md'), key: 'k' }] }]);
        expect(put).toHaveBeenCalledTimes(2);
    });

    it('sameBody: identical serialisations match, differences and key order do not', () => {
        expect(sameBody([{ a: 1, b: 2 }], [{ a: 1, b: 2 }])).toBe(true);
        expect(sameBody([{ a: 1, b: 2 }], [{ b: 2, a: 1 }])).toBe(false);
        expect(sameBody([], [{ a: 1 }])).toBe(false);
    });
});
