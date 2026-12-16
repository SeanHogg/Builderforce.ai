/**
 * memory 2026.10.105's store options on the folder store: `reloadEveryMs` equals the store's `checkpointMs` (another window's
 * commits cost a reload at most once per checkpoint), and `onError` is the host's own handler, passed through unwrapped
 * (memory's LocalSnapshotStore already catches and logs a throwing handler).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LocalSnapshotStoreOptions } from '@seanhogg/builderforce-memory/knowledge';

const seen = vi.hoisted(() => ({ opts: [] as unknown[] }));

vi.mock('@seanhogg/builderforce-memory/knowledge', async (importOriginal) => {
    const real = await importOriginal<typeof import('@seanhogg/builderforce-memory/knowledge')>();
    return {
        ...real,
        localSnapshotStore: (persistence: undefined, opts: LocalSnapshotStoreOptions & { rows: NonNullable<LocalSnapshotStoreOptions['rows']> }) => {
            seen.opts.push(opts);
            return real.localSnapshotStore(persistence, opts);
        },
    };
});
// No SQLite file: the row port is never called while the store is only built.
vi.mock('./node-knowledge/openKnowledgeDb.js', async (importOriginal) => ({
    ...(await importOriginal<typeof import('./node-knowledge/openKnowledgeDb.js')>()),
    openKnowledgeDb: () => ({ persistence: { formatNewer: false, close: () => undefined }, buffer: {}, journalMode: 'wal' }),
}));
vi.mock('./node-knowledge/statRows.js', () => ({ sqliteHashCache: () => ({}) }));

import { KNOWLEDGE_CHECKPOINT_MS, nodeKnowledgeStore } from './node-knowledge-store.js';

const lastOpts = (): LocalSnapshotStoreOptions => seen.opts[seen.opts.length - 1] as LocalSnapshotStoreOptions;

afterEach(() => { seen.opts.length = 0; });

describe('nodeKnowledgeStore store options', () => {
    it('regression: reloadEveryMs reaches the store equal to its checkpointMs', () => {
        nodeKnowledgeStore('/w');
        expect(lastOpts().checkpointMs).toBe(KNOWLEDGE_CHECKPOINT_MS);
        expect(lastOpts().reloadEveryMs).toBe(lastOpts().checkpointMs);
    });

    it('regression: the host onError reaches the store as the same handler, unwrapped', () => {
        const onError = vi.fn();
        nodeKnowledgeStore('/w', { onError });
        expect(lastOpts().onError).toBe(onError);
        const failure = new Error('checkpoint failed');
        lastOpts().onError!(failure);
        expect(onError).toHaveBeenCalledWith(failure);
    });

    it('regression: a throwing host handler is not silenced here (memory\'s store owns that guard)', () => {
        const reporterDown = new Error('reporter down');
        nodeKnowledgeStore('/w', { onError: () => { throw reporterDown; } });
        expect(() => lastOpts().onError!(new Error('x'))).toThrow(reporterDown);
    });

    it('regression: with no host handler the store gets none', () => {
        nodeKnowledgeStore('/w');
        expect(lastOpts().onError).toBeUndefined();
    });
});
