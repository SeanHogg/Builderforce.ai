/**
 * DEFER-G023: the knowledge rows compile each statement once per connection (`statementCache.ts`). Before, every keyed body read
 * compiled its SELECT (half its cost) and every apply compiled ten statements. A prepare-counting wrapper of the structural
 * `LocalSqliteDb` over a real file counts the compiles; behaviour and transaction boundaries are unchanged.
 */

import { afterEach, describe, expect, it } from 'vitest';
import type { RowChange } from '@seanhogg/builderforce-memory/knowledge';
import { localSqliteAvailable } from '../node-local-sqlite.js';
import { countingDb as openCounting, type CountingDb } from './countingDb.test-util.js';
import { ManifestBuffer } from './manifestBuffer.js';
import { SqliteKnowledgeDb } from './sqliteRows.js';
import { cachedStatement } from './statementCache.js';

const opened: CountingDb[] = [];
afterEach(() => { for (const c of opened.splice(0)) c.dispose(); });
const countingDb = (): CountingDb => { const c = openCounting(); opened.push(c); return c; };

const change = (hash: string): RowChange => ({
    upserts: { scopes: [{ rootId: 'r', title: 'r', packs: [] }], facts: [], relations: [], extracted: [[hash, []]], recheck: [] },
    deletes: { scopes: [], facts: [], relations: [], extracted: [], recheck: [] },
} as unknown as RowChange);

describe.skipIf(!localSqliteAvailable())('knowledge rows: one compiled statement per connection', () => {
    it('cachedStatement compiles a SQL text once per connection, and a new connection compiles its own', () => {
        const a = countingDb();
        const b = countingDb();
        const first = cachedStatement(a.db, 'SELECT 1 AS x');
        expect(cachedStatement(a.db, 'SELECT 1 AS x')).toBe(first);
        expect(a.prepares).toEqual(['SELECT 1 AS x']);
        cachedStatement(b.db, 'SELECT 1 AS x');
        expect(b.prepares).toEqual(['SELECT 1 AS x']);
    });

    it('a failed compile is thrown and not cached (the next call compiles again)', () => {
        const { db, prepares } = countingDb();
        expect(() => cachedStatement(db, 'SELECT * FROM no_such_table')).toThrow(/no such table/);
        expect(() => cachedStatement(db, 'SELECT * FROM no_such_table')).toThrow(/no such table/);
        expect(prepares).toHaveLength(2);
    });

    it('regression: 100 loadExtracted calls compile the keyed SELECT once, and still read each body', async () => {
        const { db, prepares } = countingDb();
        const rows = new SqliteKnowledgeDb(db, new ManifestBuffer());
        db.prepare('INSERT INTO extracted(hash, json) VALUES (?, ?)').run('h1', JSON.stringify([{ kind: 'x' }]));
        prepares.length = 0;
        for (let i = 0; i < 100; i++) {
            expect(await rows.loadExtracted(i % 2 === 0 ? 'h1' : 'missing')).toEqual(i % 2 === 0 ? [{ kind: 'x' }] : undefined);
        }
        expect(prepares).toEqual(['SELECT json FROM extracted WHERE hash = ?']);
    });

    it('regression: a second apply compiles nothing new, and both applies commit (generation 1, then 2)', async () => {
        const { db, prepares } = countingDb();
        const rows = new SqliteKnowledgeDb(db, new ManifestBuffer());
        expect((await rows.apply(change('h1'))).generation).toBe(1);
        const afterFirst = prepares.length;
        expect((await rows.apply(change('h2'))).generation).toBe(2);
        expect(prepares.length).toBe(afterFirst);
        expect(await rows.loadExtracted('h2')).toEqual([]);
        expect(rows.getMeta('generation')).toBe('2');
    });

    it('regression: getMeta / setMeta compile their statements once', () => {
        const { db, prepares } = countingDb();
        const rows = new SqliteKnowledgeDb(db, new ManifestBuffer()); // the constructor already reads `generation` through getMeta
        for (let i = 0; i < 10; i++) { rows.setMeta('k', String(i)); expect(rows.getMeta('k')).toBe(String(i)); }
        const compiles = (sql: string): number => prepares.filter((p) => p === sql).length;
        expect(compiles('SELECT v FROM meta WHERE k = ?')).toBe(1);
        expect(compiles('INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')).toBe(1);
    });

    it('regression: a failed apply still rolls back and a cached statement is reused after it', async () => {
        const { db } = countingDb();
        const rows = new SqliteKnowledgeDb(db, new ManifestBuffer());
        await rows.apply(change('h1'));
        const bad = { ...change('h3'), upserts: { ...change('h3').upserts, recheck: [null] } } as unknown as RowChange; // NOT NULL key fails
        await expect(rows.apply(bad)).rejects.toThrow();
        expect(await rows.loadExtracted('h3')).toBeUndefined(); // the extract row of the failed apply was rolled back
        expect((await rows.apply(change('h4'))).generation).toBe(2);
    });
});
