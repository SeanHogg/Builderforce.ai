/**
 * DEFER-G023: the fact store (`factStoreRows.ts`), the candidate rows (`factCandidateRows.ts`) and the pre-images
 * (`preimageRows.ts`) share the knowledge connection and compile each statement ONCE per connection through `statementCache.ts`
 * (before, every call compiled its SQL again). Counted with the prepare-counting wrapper over a real file: run every operation
 * several times and no SQL text may be compiled twice. The rows still land.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { localSqliteAvailable } from '../node-local-sqlite.js';
import { countingDb as openCounting, type CountingDb } from './countingDb.test-util.js';
import { sqliteCandidateRows } from './factCandidateRows.js';
import { sqliteFactStore } from './factStoreRows.js';
import { ManifestBuffer } from './manifestBuffer.js';
import { putPreimages, readPreimages, sweepPreimages, unpinPreimages } from './preimageRows.js';
import { SqliteKnowledgeDb } from './sqliteRows.js';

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

/** The SQL texts compiled more than once (each should be compiled once per connection). */
const recompiled = (prepares: readonly string[]): string[] => [...new Set(prepares.filter((p, i) => prepares.indexOf(p) !== i))];

describe.skipIf(!localSqliteAvailable())('fact, candidate and pre-image rows: one compiled statement per connection', () => {
    it('regression: the fact store compiles each statement once across generations of writes, reads, sweeps and resets', async () => {
        const { rows, prepares } = store();
        const facts = sqliteFactStore(rows, 'root');
        for (let generation = 1; generation <= 3; generation++) {
            const hash = `o${generation}`;
            await facts.putObjects(new Map([[hash, `{"n":${generation}}`]]));
            await facts.writeManifest(
                { epoch: '', generation, puts: new Map([['a.ts', { factsHash: hash, contentHash: `c${generation}`, kinds: {} }]]), deletes: [] } as never,
                [{ rule: 'r', focus: `f${generation}`, row: generation }] as never,
                generation > 1 ? [`r\u0000f${generation - 1}`] : [],
            );
            await facts.readManifest();
            await facts.getObjects([hash]);
            await facts.derivedRows();
            await facts.readVersion();
        }
        expect(await facts.sweepObjects({ epoch: '', generation: 3 })).toBe(2); // o1 and o2 are named by no manifest entry
        expect(await facts.sweepObjects({ epoch: '', generation: 4 })).toBe(0);
        await facts.reset();
        await facts.reset();

        expect(prepares.length).toBeGreaterThan(0);
        expect(recompiled(prepares)).toEqual([]);
        // Each of the three reset deletes is its own fixed text, compiled once.
        for (const table of ['fact_object', 'fact_manifest', 'fact_derived']) {
            expect(prepares.filter((p) => p === `DELETE FROM ${table} WHERE root_id = ?`)).toHaveLength(1);
        }
        expect((await facts.readManifest()).files.size).toBe(0);
    });

    it('regression: the fact store still reads its rows after the statements are cached', async () => {
        const { rows } = store();
        const facts = sqliteFactStore(rows, 'root');
        await facts.putObjects(new Map([['o1', '{"n":1}']]));
        await facts.writeManifest({ epoch: '', generation: 1, puts: new Map([['a.ts', { factsHash: 'o1', contentHash: 'c1', kinds: {} }]]), deletes: [] } as never, [], []);
        for (let i = 0; i < 2; i++) {
            expect((await facts.getObjects(['o1'])).get('o1')).toBe('{"n":1}');
            expect((await facts.readManifest()).files.get('a.ts')).toMatchObject({ factsHash: 'o1' });
            expect(await facts.readVersion()).toEqual({ epoch: '', generation: 1 });
        }
    });

    it('regression: the candidate rows compile their put, delete and load once, however often they run', async () => {
        const { rows, prepares } = store();
        const candidates = sqliteCandidateRows(rows, 'root');
        for (let i = 0; i < 4; i++) {
            await candidates.write([{ path: `f${i}.ts`, hash: `h${i}`, mounts: [] }], i > 0 ? [`f${i - 1}.ts`] : []);
            await candidates.load();
        }
        expect(recompiled(prepares)).toEqual([]);
        // Its own three texts (put, delete, load); the write transaction's `format` meta upsert is the store's, compiled once too.
        expect(prepares.filter((p) => p.includes('fact_candidate'))).toHaveLength(3);
        expect([...(await candidates.load()).keys()]).toEqual(['f3.ts']);
    });

    it('regression: the pre-images compile each statement once across runs, reads, unpins and sweeps', async () => {
        const { rows, prepares } = store();
        for (let run = 0; run < 3; run++) {
            await putPreimages(rows, `run${run}`, [{ hash: `p${run}`, bytes: new Uint8Array([run, 1, 2]) }], 1_000 + run);
            expect((await readPreimages(rows, [`p${run}`])).get(`p${run}`)).toEqual(new Uint8Array([run, 1, 2]));
            await unpinPreimages(rows, `run${run}`, 2_000 + run);
            await sweepPreimages(rows, 3_000, 10_000); // nothing is old enough yet
        }
        expect(recompiled(prepares)).toEqual([]);
        expect(prepares.length).toBeGreaterThan(0);
        expect(await sweepPreimages(rows, 100_000, 10_000)).toBe(3); // all three were unpinned long enough ago
        expect(recompiled(prepares)).toEqual([]);
    });
});
