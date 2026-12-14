/**
 * `loadExtracted` and `readCommitted` share one keyed JSON-row reader. These lock the read behaviour both had before the
 * consolidation: the parsed body of the row with that key, undefined for a missing key, and no cross-table or cross-key bleed.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { localSqliteAvailable } from '../node-local-sqlite.js';
import { nodeKnowledgeStore, type NodeKnowledgeStore } from '../node-knowledge-store.js';

const folders: string[] = [];
const open: NodeKnowledgeStore[] = [];
afterEach(() => {
    for (const o of open.splice(0)) { try { o.close(); } catch { /* closed */ } }
    for (const f of folders.splice(0)) rmSync(f, { recursive: true, force: true });
});
const opened = (): NodeKnowledgeStore => {
    const dir = mkdtempSync(join(tmpdir(), 'keyed-read-'));
    folders.push(dir);
    const k = nodeKnowledgeStore(dir);
    open.push(k);
    return k;
};

describe.skipIf(!localSqliteAvailable())('SqliteKnowledgeDb keyed reads', () => {
    it('regression: loadExtracted returns the parsed body of that hash, and undefined for a hash with no row', async () => {
        const k = opened();
        const body = [{ kind: 'symbol', name: 'a' }];
        k.persistence.db.prepare('INSERT INTO extracted(hash, json) VALUES (?, ?)').run('h1', JSON.stringify(body));
        k.persistence.db.prepare('INSERT INTO extracted(hash, json) VALUES (?, ?)').run('h2', '[]');
        expect(await k.persistence.loadExtracted('h1')).toEqual(body);
        expect(await k.persistence.loadExtracted('h2')).toEqual([]);
        expect(await k.persistence.loadExtracted('missing')).toBeUndefined();
    });

    it('regression: readCommitted returns the parsed manifest of that source, and undefined for a source with no row', async () => {
        const k = opened();
        const entries = [{ id: 'f0', hash: 'h1' }, { id: 'f1', hash: 'h2' }];
        k.persistence.db.prepare('INSERT INTO manifest(source_id, json) VALUES (?, ?)').run('knowledge:a', JSON.stringify(entries));
        expect(await k.persistence.readCommitted('knowledge:a')).toEqual(entries);
        expect(await k.persistence.readCommitted('knowledge:b')).toBeUndefined();
    });

    it('regression: each reader reads only its own table (a key present in the other table is not found)', async () => {
        const k = opened();
        k.persistence.db.prepare('INSERT INTO extracted(hash, json) VALUES (?, ?)').run('shared', '[1]');
        k.persistence.db.prepare('INSERT INTO manifest(source_id, json) VALUES (?, ?)').run('other', '[2]');
        expect(await k.persistence.readCommitted('shared')).toBeUndefined();
        expect(await k.persistence.loadExtracted('other')).toBeUndefined();
        expect(await k.persistence.loadExtracted('shared')).toEqual([1]);
        expect(await k.persistence.readCommitted('other')).toEqual([2]);
    });
});
