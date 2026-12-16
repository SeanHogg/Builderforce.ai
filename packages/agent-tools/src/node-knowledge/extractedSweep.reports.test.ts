/**
 * The extract sweep moved out of `sqliteRows.ts` (`extractedSweep.ts`). An unreadable manifest row used to be skipped by a silent
 * catch; it still names no hash (its bodies stay collectable), but it is now REPORTED to the caller's `onError`, with the row's
 * `source_id` in the message and the parse error as its cause.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { localSqliteAvailable } from '../node-local-sqlite.js';
import { nodeKnowledgeStore, type NodeKnowledgeStore } from '../node-knowledge-store.js';
import * as fromModule from './extractedSweep.js';
import * as fromRows from './sqliteRows.js';

const folders: string[] = [];
const open: NodeKnowledgeStore[] = [];
afterEach(() => {
    for (const o of open.splice(0)) o.close();
    for (const f of folders.splice(0)) rmSync(f, { recursive: true, force: true });
});
const opened = (): NodeKnowledgeStore => {
    const dir = mkdtempSync(join(tmpdir(), 'extract-sweep-report-'));
    folders.push(dir);
    const k = nodeKnowledgeStore(dir);
    open.push(k);
    return k;
};
const hashOf = (i: number): string => `${i}`.padStart(64, '0');
const putManifestJson = (k: NodeKnowledgeStore, sourceId: string, json: string): void => {
    k.persistence.db.prepare('INSERT INTO manifest(source_id, json) VALUES (?, ?)').run(sourceId, json);
};

describe.skipIf(!localSqliteAvailable())('extract sweep: an unreadable manifest row is reported', () => {
    it('regression: manifestHashes reports the unreadable row (source id, parse cause) and still returns the readable hashes', async () => {
        const k = opened();
        putManifestJson(k, 'knowledge:a', JSON.stringify([{ id: 'f0', hash: hashOf(1) }]));
        putManifestJson(k, 'knowledge:broken', '{not json');
        const reported: unknown[] = [];
        const hashes = await fromModule.manifestHashes(k.persistence, (e) => reported.push(e));
        expect([...hashes]).toEqual([hashOf(1)]);
        expect(reported).toHaveLength(1);
        expect(String((reported[0] as Error).message)).toContain('knowledge:broken');
        expect((reported[0] as Error).cause).toBeInstanceOf(SyntaxError);
    });

    it('regression: the sweep\'s in-transaction re-read reports through opts.onError too, and the sweep still completes', async () => {
        const k = opened();
        const ins = k.persistence.db.prepare('INSERT INTO extracted(hash, json) VALUES (?, ?)');
        for (const i of [1, 2]) ins.run(hashOf(i), '[]');
        putManifestJson(k, 'knowledge:broken', '[oops');
        const reported: unknown[] = [];
        const deleted = await fromModule.sweepExtracted(k.persistence, { listed: [hashOf(1)], retained: [] }, { yieldTurn: async () => undefined, onError: (e) => reported.push(e) });
        expect(deleted).toBe(1);
        expect(reported).toHaveLength(1);
        expect(String((reported[0] as Error).message)).toContain('knowledge:broken');
    });

    it('regression: sqliteRows re-exports the moved sweep, so its importers are unchanged', () => {
        expect(fromRows.sweepExtracted).toBe(fromModule.sweepExtracted);
        expect(fromRows.manifestHashes).toBe(fromModule.manifestHashes);
        expect(fromRows.EXTRACTED_SWEEP_BATCH).toBe(fromModule.EXTRACTED_SWEEP_BATCH);
    });
});
