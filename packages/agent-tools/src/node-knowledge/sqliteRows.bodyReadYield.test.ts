/**
 * Release run 50183571650 (`/scan`, CPU profile): the review's body preload (`getExtracted` → `loadExtracted`, a promise chain
 * that never leaves the microtask queue) held the extension host for 121 ms in one block. A body read now hands the event loop
 * back when the time budget is due. An apply is ONE synchronous `BEGIN IMMEDIATE … COMMIT` and never yields inside its
 * transaction: that would hold the write lock across loop turns, and other windows would sit in a synchronous busy wait.
 * Real SQLite file; the budget is a counting fake.
 */

import { afterEach, describe, expect, it } from 'vitest';
import type { TimeBudget } from '../knowledge/timeBudgetedYield.js';
import { localSqliteAvailable } from '../node-local-sqlite.js';
import { countingDb as openCounting, type CountingDb } from './countingDb.test-util.js';
import { bigChange } from './knowledgeRows.test-util.js';
import { ManifestBuffer } from './manifestBuffer.js';
import { SqliteKnowledgeDb } from './sqliteRows.js';

const opened: CountingDb[] = [];
afterEach(() => { for (const c of opened.splice(0)) c.dispose(); });

/** A budget that is due after every `every` clock reads; a pause counts, takes one real loop turn, and starts a fresh slice. */
function countingBudget(every: number): { budget: TimeBudget; pauses: () => number } {
    let reads = 0;
    let pauses = 0;
    return {
        budget: {
            due: () => ++reads >= every,
            pause: async () => { pauses++; reads = 0; await new Promise<void>((resolve) => setImmediate(resolve)); },
        },
        pauses: () => pauses,
    };
}

function store(budget: TimeBudget): { rows: SqliteKnowledgeDb; count: (table: string) => number } {
    const c = openCounting();
    opened.push(c);
    const rows = new SqliteKnowledgeDb(c.db, new ManifestBuffer(), { budget });
    return { rows, count: (table) => Number((c.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n) };
}

describe.skipIf(!localSqliteAvailable())('knowledge body reads hand the event loop back; writes never do', () => {
    it('regression: a run of body reads in one promise chain yields when the budget is due', async () => {
        const { rows } = store(countingBudget(Number.POSITIVE_INFINITY).budget);
        await rows.apply(bigChange(30));
        const reads = countingBudget(10);
        const reader = new SqliteKnowledgeDb(rows.db, new ManifestBuffer(), { budget: reads.budget });
        const bodies = await Promise.all(Array.from({ length: 30 }, (_, i) => reader.loadExtracted(`h${i}`)));
        expect(bodies[7]).toEqual([{ kind: 'x', i: 7 }]);
        expect(reads.pauses()).toBe(3);
    });

    it('regression: an apply is one synchronous transaction: it never yields, even with the budget always due', async () => {
        const { budget, pauses } = countingBudget(1);
        const { rows, count } = store(budget);
        const result = await rows.apply(bigChange(40));
        expect(result.generation).toBe(1);
        expect(pauses()).toBe(0);
        expect(count('fact')).toBe(40);
    });

    it('a migration\'s transaction writes its change in one block: it never pauses', async () => {
        const { budget, pauses } = countingBudget(1);
        const { rows, count } = store(budget);
        await rows.transaction((w) => { w.upsert(bigChange(12)); });
        expect(pauses()).toBe(0);
        expect(count('fact')).toBe(12);
    });
});
