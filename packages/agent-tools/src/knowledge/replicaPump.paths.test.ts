/**
 * MEM-04: a source path with a way out of the root (`..`, absolute, drive) is a path the server refuses (`422 bad_pack`),
 * so the pump leaves it out and records it exactly like a control character — it never stalls the root or 422s the pack.
 */
import { describe, expect, it } from 'vitest';
import { srcRef } from '@seanhogg/builderforce-memory/knowledge';
import { pumpReplica, type ReplicaClient } from './replicaPump.js';
import { extraction, fakeServer, hashOf, pathOf, ROOT, world, type World } from './replicaTestkit.test-util.js';

const pump = (w: World, client: ReplicaClient) =>
    pumpReplica({ queue: w.queue, local: w.local, client, signal: new AbortController().signal, rootId: ROOT, sources: async () => w.sources, projectId: 1 });

const addFile = async (w: World, path: string, i: number): Promise<void> => {
    const hash = hashOf(i), ref = srcRef(ROOT, path);
    await w.store.putExtracted!(hash, [extraction(path, hash)]);
    await w.store.markStale({ rootId: ROOT }, ref as never, hash);
    w.sources.push({ ref, hash });
};

describe('a source path that leaves the root', () => {
    it.each(['../outside.ts', '/etc/passwd', 'C:/Windows/win.ini'])('regression: %s is left out of the pack and recorded; the rest lands', async (path) => {
        const w = world();
        await w.review(0, 2);
        await addFile(w, path, 91);
        const srv = fakeServer();
        const state = await pump(w, srv.client);
        const pack = srv.syncs()[0]!.pack!;
        expect(pack.files?.map((f) => f.path)).toEqual([pathOf(0), pathOf(1)]);
        expect(state.failed).toHaveLength(1);
        expect(state.failed[0]!.reason).toMatch(/leaves the root/);
        expect(state.dirty).toBe(0);
        expect(srv.syncs()).toHaveLength(1);
    });
});
