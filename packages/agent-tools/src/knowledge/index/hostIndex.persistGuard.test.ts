/**
 * G128: the last good persisted index survives. A host whose stored file cannot be read serves a stand-in index (empty, then
 * seeded) but never writes it over the file (`hostIndexStore.ts`) — after a failed load, and after a commit whose rollback
 * failed (the engine dropped) followed by a reload whose read failed. Once the file reads again the stand-in is retired and the
 * file is loaded. A write nothing re-derives (a review's graph, a review's retire) is never acknowledged on the stand-in: it
 * retires the stand-in first when the file reads again, and is refused while it does not.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadKnowledgeIndex, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { IndexUnreadableError } from './hostIndexStore.js';
import { knowledgeIndexPath } from './persistence.js';
import { seedCodeCards } from './seedCode.js';
import {
    deferred, failCommitAndRollback, fileGraph, flakyReads, manualIdle, memoryFiles, withinGuard, WORKSPACE_FILES, type MemoryFiles,
} from './testkit.test-util.js';

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);
const CLAIM = 'fact:claim:lease-end';

const claimGraph: KnowledgeGraph = {
    scope: { rootId: ROOT, packs: ['docs'], digest: 'd' },
    nodes: [{ ref: CLAIM, kind: 'claim', label: 'The lease ends on 1 June.', pack: 'docs', importance: 0.5, origin: 'judged' }],
    edges: [], findings: [], stats: { sources: 0, nodes: 1, stale: 0, truncated: false },
} as never;

/** A first session persisted `graph`'s cards: the good file, its bytes, digest and size. */
async function persistedBy(fill: (index: ReturnType<typeof createHostKnowledgeIndex>) => Promise<void>) {
    const files = memoryFiles();
    const first = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle: manualIdle() });
    await fill(first);
    await first.flush();
    const good = files.store.get(PATH)!.slice();
    return { files, good, digest: await first.digest(), size: await first.size() };
}

function expectFileUnchanged(files: MemoryFiles, good: Uint8Array, renames: number): void {
    expect(files.renames).toHaveLength(renames);
    expect(Buffer.compare(Buffer.from(files.store.get(PATH)!), Buffer.from(good))).toBe(0);
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('host knowledge index — the last good file survives (G128)', () => {
    it('regression: a commit and its rollback failing together, then a reload whose read fails, never write the stand-in over the last good file', async () => {
        const { files, good, digest } = await persistedBy((ix) => ix.upsertGraph(fileGraph(ROOT, 20)));
        const errors: unknown[] = [];
        const idle = manualIdle();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle, onError: (e) => errors.push(e) });
        expect(await index.digest()).toBe(digest);
        const renames = files.renames.length;
        const reads = flakyReads(files);

        failCommitAndRollback();
        const failure = (await index.upsertGraph(fileGraph(ROOT, 10, 500)).catch((e: unknown) => e)) as Error;
        vi.restoreAllMocks();
        expect(failure.message).toBe('engine down');
        expect((failure.cause as Error).message).toBe('restore failed');

        // The reload's read fails: a stand-in (empty) serves, and the failure is reported once.
        reads.fail(true);
        expect(await index.size()).toBe(0);
        expect(errors).toEqual([reads.error]);
        // The session keeps writing to the stand-in; every idle pass and flush leaves the file byte-identical.
        await index.upsertGraph(fileGraph(ROOT, 3, 900));
        expect(idle.pending()).toBe(true);
        await idle.run();
        await index.flush();
        expect(await index.size()).toBe(3);
        expectFileUnchanged(files, good, renames);
        expect(loadKnowledgeIndex(files.store.get(PATH)!).digest()).toBe(digest);
    });

    it('regression: a transient read error at load serves a stand-in that is never saved; once the file reads, the next load recovers it and saving resumes', async () => {
        const { files, good, digest, size } = await persistedBy((ix) => ix.upsertGraph(fileGraph(ROOT, 20)));
        const renames = files.renames.length;
        const reads = flakyReads(files);
        reads.fail(true);
        const errors: unknown[] = [];
        const idle = manualIdle();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle, onError: (e) => errors.push(e) });

        expect(await index.size()).toBe(0);
        await index.upsertGraph(fileGraph(ROOT, 2, 700));
        await idle.run();
        await index.flush();
        expectFileUnchanged(files, good, renames);
        expect(errors).toEqual([reads.error]);

        // Still failing: the stand-in stays (and stays unsaved).
        await index.flush();
        expect(await index.size()).toBe(2);
        expectFileUnchanged(files, good, renames);

        // The file reads again: the next idle pass retires the stand-in, the next use loads the last good revision.
        reads.fail(false);
        await index.flush();
        expect(await index.digest()).toBe(digest);
        expect(await index.size()).toBe(size);
        expectFileUnchanged(files, good, renames);

        // A successor of the file again: a new write is saved.
        await index.upsertGraph(fileGraph(ROOT, 1, 800));
        await idle.run();
        expect(files.renames).toHaveLength(renames + 1);
        expect(loadKnowledgeIndex(files.store.get(PATH)!).digest()).toBe(await index.digest());
        expect(loadKnowledgeIndex(files.store.get(PATH)!).size()).toBe(size + 1);
        expect(errors).toEqual([reads.error]);
    });

    it('regression: a stand-in the seed filled (code cards only, none of the stored review claims) is never persisted over the file that holds them', async () => {
        const { files, good, size } = await persistedBy(async (ix) => {
            await seedCodeCards(ix, WORKSPACE_FILES);
            await ix.upsertFromGraph(claimGraph);
        });
        expect(loadKnowledgeIndex(good).has(CLAIM)).toBe(true);
        const renames = files.renames.length;
        const reads = flakyReads(files);
        reads.fail(true);

        const seeded = deferred<Set<string>>();
        const idle = manualIdle();
        const index = createHostKnowledgeIndex({
            rootId: ROOT, path: PATH, files, idle, onError: () => {},
            seed: async (ix) => { seeded.resolve(await seedCodeCards(ix, WORKSPACE_FILES)); },
        });
        expect(await index.size()).toBe(0);
        const codeCards = await withinGuard(seeded.promise);
        // The stand-in holds the seed's cards only: one fewer than the file (the review's claim).
        expect(codeCards.size).toBe(size - 1);
        expect(await index.size()).toBe(size - 1);
        expect((await index.search('lease ends')).map((h) => h.id)).not.toContain(CLAIM);

        expect(idle.pending()).toBe(true);
        await idle.run();
        await index.flush();
        await index.flush();
        expectFileUnchanged(files, good, renames);
        expect(loadKnowledgeIndex(files.store.get(PATH)!).has(CLAIM)).toBe(true);
    });
    it('regression: a review graph or retire on a stand-in is refused while the file cannot be read — never acknowledged, then lost when the stand-in retires', async () => {
        const { files, good } = await persistedBy((ix) => ix.upsertGraph(fileGraph(ROOT, 20)));
        const renames = files.renames.length;
        const reads = flakyReads(files);
        reads.fail(true);
        const errors: unknown[] = [];
        const idle = manualIdle();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle, onError: (e) => errors.push(e) });
        expect(await index.size()).toBe(0);
        // The seed's own kind of write still lands on the stand-in (every load re-derives it).
        const derived = fileGraph(ROOT, 2, 700);
        await index.upsertGraph(derived);

        const refused = (await index.upsertFromGraph(claimGraph).catch((e: unknown) => e)) as IndexUnreadableError;
        expect(refused).toBeInstanceOf(IndexUnreadableError);
        expect(refused.cause).toBe(reads.error);
        expect(await index.size()).toBe(2);
        expect((await index.search('lease ends')).map((h) => h.id)).not.toContain(CLAIM);

        // A review's retire is refused the same way (reported: it is fire-and-forget) and removes nothing.
        index.removeSources!([derived.nodes[0]!.ref]);
        // The next exclusive section runs after the retire's.
        await withinGuard(index.flush());
        expect(await index.size()).toBe(2);
        expect(errors).toEqual([reads.error, expect.any(IndexUnreadableError)]);

        await idle.run();
        await index.flush();
        expectFileUnchanged(files, good, renames);
    });

    it('regression: once the file reads again, a review graph retires the stand-in first and lands on the last good revision, then is persisted', async () => {
        const { files, good, size } = await persistedBy((ix) => ix.upsertGraph(fileGraph(ROOT, 20)));
        const renames = files.renames.length;
        const reads = flakyReads(files);
        reads.fail(true);
        const idle = manualIdle();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle, onError: () => {} });
        expect(await index.size()).toBe(0);
        await index.upsertGraph(fileGraph(ROOT, 2, 700));
        expectFileUnchanged(files, good, renames);

        reads.fail(false);
        await withinGuard(index.upsertFromGraph(claimGraph));
        // The stand-in's derived cards went with it; the review's claim sits on the reloaded last good revision.
        expect(await index.size()).toBe(size + 1);
        expect((await index.search('lease ends')).map((h) => h.id)).toContain(CLAIM);
        expect(idle.pending()).toBe(true);
        await idle.run();
        expect(files.renames).toHaveLength(renames + 1);
        const saved = loadKnowledgeIndex(files.store.get(PATH)!);
        expect(saved.has(CLAIM)).toBe(true);
        expect(saved.size()).toBe(size + 1);
    });

    it('an in-memory host (no file) takes review writes as before', async () => {
        const index = createHostKnowledgeIndex({ rootId: ROOT, idle: manualIdle() });
        await index.upsertFromGraph(claimGraph);
        expect((await index.search('lease ends')).map((h) => h.id)).toContain(CLAIM);
    });
});
