/**
 * A sweep re-reads the manifests inside every batch's write transaction, so one unreadable manifest row was met once PER BATCH.
 * It is now reported once per sweep. A caller with no `onError` (the editor's sweep) is reported to through the store's
 * `onUnreadableManifest` instead of being silently skipped.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { localSqliteAvailable } from '../node-local-sqlite.js';
import { nodeKnowledgeStore, type NodeKnowledgeStore } from '../node-knowledge-store.js';
import { manifestHashes, sweepExtracted } from './extractedSweep.js';

const folders: string[] = [];
const open: NodeKnowledgeStore[] = [];
afterEach(() => {
    for (const o of open.splice(0)) o.close();
    for (const f of folders.splice(0)) rmSync(f, { recursive: true, force: true });
});
const opened = (): NodeKnowledgeStore => {
    const dir = mkdtempSync(join(tmpdir(), 'extract-sweep-once-'));
    folders.push(dir);
    const k = nodeKnowledgeStore(dir);
    open.push(k);
    return k;
};
const hashOf = (i: number): string => `${i}`.padStart(64, '0');
/** Three collectable bodies and one unreadable manifest row. */
const seeded = (): NodeKnowledgeStore => {
    const k = opened();
    const ins = k.persistence.db.prepare('INSERT INTO extracted(hash, json) VALUES (?, ?)');
    for (const i of [1, 2, 3]) ins.run(hashOf(i), '[]');
    k.persistence.db.prepare('INSERT INTO manifest(source_id, json) VALUES (?, ?)').run('knowledge:broken', '{not json');
    return k;
};
const noYield = async (): Promise<void> => undefined;

describe.skipIf(!localSqliteAvailable())('extract sweep: an unreadable manifest row is reported once per sweep', () => {
    it('regression: a bad row re-read by 3 batches is reported once, and every batch still runs', async () => {
        const k = seeded();
        const reported: unknown[] = [];
        const deleted = await sweepExtracted(k.persistence, { listed: [], retained: [] }, { batch: 1, yieldTurn: noYield, onError: (e) => reported.push(e) });
        expect(deleted).toBe(3);
        expect(reported).toHaveLength(1);
        expect(String((reported[0] as Error).message)).toContain('knowledge:broken');
    });

    it('regression: a second sweep reports the row again (the once-only set is per sweep, not per process)', async () => {
        const k = seeded();
        const reported: unknown[] = [];
        await sweepExtracted(k.persistence, { listed: [], retained: [] }, { batch: 1, yieldTurn: noYield, onError: (e) => reported.push(e) });
        k.persistence.db.prepare('INSERT INTO extracted(hash, json) VALUES (?, ?)').run(hashOf(4), '[]');
        await sweepExtracted(k.persistence, { listed: [], retained: [] }, { batch: 1, yieldTurn: noYield, onError: (e) => reported.push(e) });
        expect(reported).toHaveLength(2);
    });

    it('regression: with no onError, the sweep and manifestHashes report through the store\'s onUnreadableManifest', async () => {
        const k = seeded();
        const reported: unknown[] = [];
        k.persistence.onUnreadableManifest = (e) => reported.push(e);
        await manifestHashes(k.persistence);
        await sweepExtracted(k.persistence, { listed: [], retained: [] }, { batch: 1, yieldTurn: noYield });
        expect(reported).toHaveLength(2); // one from manifestHashes, one (not three) from the three-batch sweep
        for (const e of reported) expect(String((e as Error).message)).toContain('knowledge:broken');
    });

    it('a caller\'s onError wins over the store\'s reporter', async () => {
        const k = seeded();
        const store: unknown[] = [];
        const caller: unknown[] = [];
        k.persistence.onUnreadableManifest = (e) => store.push(e);
        await sweepExtracted(k.persistence, { listed: [], retained: [] }, { batch: 1, yieldTurn: noYield, onError: (e) => caller.push(e) });
        expect(caller).toHaveLength(1);
        expect(store).toHaveLength(0);
    });
});
