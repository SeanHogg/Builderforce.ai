/**
 * Test builders for the knowledge file's rows (`sqliteRows.ts`, `changeRows.ts`): ONE `RowChange` builder for every test that
 * needs a change of a given size.
 */

import type { RowChange } from '@seanhogg/builderforce-memory/knowledge';

export interface BigChangeOptions {
    /** Extra characters in each fact's text (a large change for the write-ahead log). Default 0. */
    padding?: number;
    /** One body per fact (`h<i>` → `[{ kind: 'x', i }]`). Default true. */
    bodies?: boolean;
}

/** One scope `r`, `facts` facts (`f<i>`), and by default one body per fact: `facts * 2 + 1` statement runs. */
export function bigChange(facts: number, opts: BigChangeOptions = {}): RowChange {
    const pad = 'x'.repeat(opts.padding ?? 0);
    return {
        upserts: {
            scopes: [{ rootId: 'r', title: 'r', packs: [] }],
            facts: Array.from({ length: facts }, (_, i) => ['r', { key: `f${i}`, text: `fact ${i}${pad ? ` ${pad}` : ''}` }]),
            relations: [],
            extracted: opts.bodies === false ? [] : Array.from({ length: facts }, (_, i) => [`h${i}`, [{ kind: 'x', i }]]),
            recheck: [],
        },
        deletes: { scopes: [], facts: [], relations: [], extracted: [], recheck: [] },
    } as unknown as RowChange;
}
