/**
 * DEFER-G023: the manifest write (`manifestBuffer.ts` `writeManifestEntries`) and the stat rows (`statRows.ts`, `deleteStatOf`
 * and the delta write) compile each statement once per connection through `statementCache.ts`, like the rows of `sqliteRows.ts`.
 * Counted with the prepare-counting wrapper over a real file.
 */

import { afterEach, describe, expect, it } from 'vitest';
import type { StatDelta } from '@seanhogg/builderforce-memory/knowledge';
import { localSqliteAvailable } from '../node-local-sqlite.js';
import { countingDb as openCounting, type CountingDb } from './countingDb.test-util.js';
import { ManifestBuffer, writeManifestEntries } from './manifestBuffer.js';
import { SqliteKnowledgeDb } from './sqliteRows.js';
import { deleteStatOf, writeStatDelta } from './statRows.js';

const opened: CountingDb[] = [];
afterEach(() => { for (const c of opened.splice(0)) c.dispose(); });

/** A counting connection with the knowledge schema in place (the store creates it), and its compiles so far cleared. */
function store(): CountingDb & { rows: SqliteKnowledgeDb } {
    const c = openCounting();
    opened.push(c);
    const rows = new SqliteKnowledgeDb(c.db, new ManifestBuffer());
    c.prepares.length = 0;
    return { ...c, rows };
}

const compiles = (prepares: string[], fragment: string): number => prepares.filter((p) => p.includes(fragment)).length;

describe.skipIf(!localSqliteAvailable())('manifest and stat rows: one compiled statement per connection', () => {
    it('regression: writeManifestEntries compiles its upsert and delete once, in each mode, however often it runs', () => {
        const { db, prepares } = store();
        for (let i = 0; i < 5; i++) {
            writeManifestEntries(db, new Map([[`s${i}`, [{ id: 'f', hash: `h${i}` }]], [`gone${i}`, null]]) as never);
            writeManifestEntries(db, new Map([[`k${i}`, [{ id: 'f', hash: `k${i}` }]]]) as never, 'keep');
        }
        expect(compiles(prepares, 'DO UPDATE SET json = excluded.json')).toBe(1);
        expect(compiles(prepares, 'DO NOTHING')).toBe(1);
        expect(compiles(prepares, 'DELETE FROM manifest WHERE source_id = ?')).toBe(1);
        expect(prepares).toHaveLength(3);
        // The writes still land.
        expect(db.prepare('SELECT COUNT(*) AS n FROM manifest').get()).toEqual({ n: 10 });
    });

    it('regression: deleteStatOf compiles its two deletes once, however many roots it removes', () => {
        const { db, prepares } = store();
        for (let i = 0; i < 5; i++) deleteStatOf(db, `root${i}`);
        expect(prepares.sort()).toEqual(['DELETE FROM meta WHERE k = ?', 'DELETE FROM stat WHERE root_id = ?']);
    });

    it('regression: a second stat delta compiles nothing new, and both deltas land', async () => {
        const { db, prepares, rows } = store();
        const delta = (path: string): StatDelta => ({ rule: 'r1', upserts: [{ path, size: 1, mtimeNs: 1n, hash: `h-${path}` }], deletes: [], writtenAtNs: 5n } as unknown as StatDelta);
        await writeStatDelta(rows, 'root', delta('a.ts'));
        const afterFirst = prepares.length;
        await writeStatDelta(rows, 'root', delta('b.ts'));
        expect(prepares.length).toBe(afterFirst);
        expect(db.prepare('SELECT COUNT(*) AS n FROM stat WHERE root_id = ?').get('root')).toEqual({ n: 2 });
    });
});
