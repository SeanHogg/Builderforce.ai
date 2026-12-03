/**
 * AE-G077 Phase 2: the `extracted` table was never collected (3.5 GB on one root). `sweepExtracted` deletes the rows whose content hash
 * neither a currently listed file nor a manifest's retained key names, in bounded batches with a yield between them.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localSqliteAvailable } from '../node-local-sqlite.js';
import { nodeKnowledgeStore, type NodeKnowledgeStore } from '../node-knowledge-store.js';
import { manifestHashes, sweepExtracted } from './sqliteRows.js';

const folders: string[] = [];
const open: NodeKnowledgeStore[] = [];
afterEach(() => {
    for (const o of open.splice(0)) { try { o.close(); } catch { /* closed */ } }
    for (const f of folders.splice(0)) rmSync(f, { recursive: true, force: true });
});
const opened = (): NodeKnowledgeStore => {
    const dir = mkdtempSync(join(tmpdir(), 'extract-sweep-'));
    folders.push(dir);
    const k = nodeKnowledgeStore(dir);
    open.push(k);
    return k;
};

const hashOf = (i: number): string => `${i}`.padStart(64, '0');
const putRows = (k: NodeKnowledgeStore, hashes: string[]): void => {
    const ins = k.persistence.db.prepare('INSERT INTO extracted(hash, json) VALUES (?, ?)');
    for (const h of hashes) ins.run(h, '[]');
};
const putManifest = (k: NodeKnowledgeStore, sourceId: string, hashes: string[]): void => {
    k.persistence.db.prepare('INSERT INTO manifest(source_id, json) VALUES (?, ?)').run(sourceId, JSON.stringify(hashes.map((hash, i) => ({ id: `f${i}`, hash }))));
};
const held = (k: NodeKnowledgeStore): string[] => (k.persistence.db.prepare('SELECT hash FROM extracted ORDER BY hash').all() as Array<{ hash: string }>).map((r) => r.hash);

describe.skipIf(!localSqliteAvailable())('sweepExtracted', () => {
    it('regression: listed and retained hashes survive, every other row is deleted, in batches with a yield between them', async () => {
        const k = opened();
        putRows(k, Array.from({ length: 12 }, (_, i) => hashOf(i)));
        const yieldTurn = vi.fn(async () => undefined);
        const deleted = await sweepExtracted(k.persistence, { listed: [hashOf(0), hashOf(1)], retained: [hashOf(2)] }, { batch: 5, yieldTurn });
        expect(deleted).toBe(9);
        expect(held(k)).toEqual([hashOf(0), hashOf(1), hashOf(2)]);
        // 9 doomed rows at 5 per transaction: two batches, one yield between them.
        expect(yieldTurn).toHaveBeenCalledTimes(1);
    });

    it('deletes in transactions of at most the batch size', async () => {
        const k = opened();
        putRows(k, Array.from({ length: 11 }, (_, i) => hashOf(i)));
        const writes = vi.spyOn(k.persistence, 'writeOwn');
        await sweepExtracted(k.persistence, { listed: [], retained: [] }, { batch: 4, yieldTurn: async () => undefined });
        expect(writes).toHaveBeenCalledTimes(3); // 4 + 4 + 3
        expect(held(k)).toEqual([]);
    });

    it('deletes nothing when every row is kept, and touches no table schema', async () => {
        const k = opened();
        putRows(k, [hashOf(1), hashOf(2)]);
        const writes = vi.spyOn(k.persistence, 'writeOwn');
        expect(await sweepExtracted(k.persistence, { listed: [hashOf(1)], retained: [hashOf(2)] })).toBe(0);
        expect(writes).not.toHaveBeenCalled();
        expect(held(k)).toEqual([hashOf(1), hashOf(2)]);
    });

    it('regression: a hash a manifest written after the doomed list was computed references survives the sweep', async () => {
        const k = opened();
        putRows(k, [hashOf(1), hashOf(2), hashOf(3)]);
        // Another window lands a manifest naming hash 2 between the doomed read and the batch's write transaction.
        const realWrite = k.persistence.writeOwn.bind(k.persistence);
        vi.spyOn(k.persistence, 'writeOwn').mockImplementation((work) => {
            putManifest(k, 'knowledge:late', [hashOf(2)]);
            return realWrite(work);
        });
        const deleted = await sweepExtracted(k.persistence, { listed: [], retained: [] }, { yieldTurn: async () => undefined });
        expect(held(k)).toEqual([hashOf(2)]);
        expect(deleted).toBe(2);
    });

    it('a batch is clamped to at least one row', async () => {
        const k = opened();
        putRows(k, [hashOf(1), hashOf(2)]);
        expect(await sweepExtracted(k.persistence, { listed: [], retained: [] }, { batch: 0, yieldTurn: async () => undefined })).toBe(2);
        expect(held(k)).toEqual([]);
    });
});

describe.skipIf(!localSqliteAvailable())('manifestHashes', () => {
    it('names the hashes of every root\'s files manifest and analysis manifest, and skips an unreadable row', async () => {
        const k = opened();
        putManifest(k, 'knowledge:a', [hashOf(1), hashOf(2)]);
        putManifest(k, 'knowledge:a:analysis', [hashOf(3)]);
        putManifest(k, 'knowledge:b', [hashOf(4)]);
        k.persistence.db.prepare('INSERT INTO manifest(source_id, json) VALUES (?, ?)').run('knowledge:broken', '{not json');
        expect([...(await manifestHashes(k.persistence))].sort()).toEqual([hashOf(1), hashOf(2), hashOf(3), hashOf(4)]);
    });

    it('feeds the sweep: one root\'s sweep keeps what another root\'s manifest names', async () => {
        const k = opened();
        putRows(k, [hashOf(1), hashOf(2), hashOf(3)]);
        putManifest(k, 'knowledge:other-root', [hashOf(3)]);
        await sweepExtracted(k.persistence, { listed: [hashOf(1)], retained: await manifestHashes(k.persistence) });
        expect(held(k)).toEqual([hashOf(1), hashOf(3)]);
    });
});
