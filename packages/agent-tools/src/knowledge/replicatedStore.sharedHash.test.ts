import { expect, it } from 'vitest';
import { localSnapshotStore, srcRef, type Extracted } from '@seanhogg/builderforce-memory/knowledge';
import { createReplicaQueue, fileKey, memoryReplicaPersistence } from './replicaQueue.js';
import { replicatedKnowledgeStore, sameBody } from './replicatedStore.js';

it('only marks a shared-hash sibling when its source acquires that hash', async () => {
    const rootId = 'docs';
    const local = localSnapshotStore(undefined, { rows: { load: async () => undefined, apply: async () => ({ generation: 1 }) } });
    const queue = createReplicaQueue(memoryReplicaPersistence());
    const store = replicatedKnowledgeStore({ local, rootId, replica: { projectId: 1 }, queue });
    const put = store.putExtracted!;
    const a: Extracted = { sourceRef: srcRef(rootId, 'a.md'), sourceHash: 'shared', nodes: [], edges: [], keys: [] };
    const b: Extracted = { ...a, sourceRef: srcRef(rootId, 'b.md') };
    await put('shared', [a]);
    await put('new', [{ ...a, sourceHash: 'new' }]);
    await queue.settle(await queue.snapshot(), { generation: 1, digest: 'first' });

    // Reordering fields and moving the held entry in its bucket do not give a.md a new owner.
    const oldA = { keys: [], nodes: [], edges: [], sourceHash: 'shared', sourceRef: a.sourceRef };
    await put('shared', [b, oldA]);
    expect((await queue.snapshot()).keys).toEqual([fileKey('b.md', 'shared')]);
    expect(await local.hasExtracted('shared', a.sourceRef)).toBe('held');
    await queue.settle(await queue.snapshot(), { generation: 2, digest: 'second' });

    await put('shared', [b, { ...oldA, keys: [{ ref: a.sourceRef, key: 'updated' }] }]);
    expect((await queue.snapshot()).keys).toEqual([fileKey('a.md', 'shared')]);
    expect(await local.hasExtracted('shared', a.sourceRef)).toBe('current');
});

it('compares a changed entry without serializing its unchanged siblings', () => {
    const sibling = { get nodes() { throw new Error('serialized unchanged sibling'); } };
    expect(sameBody([sibling, { v: 1 }], [sibling, { v: 2 }])).toBe(false);
});
