import { describe, expect, it } from 'vitest';
import type { PartlyMeasuredFile, RunDelta } from '../contract.js';
import { deltaWith, dupFinding } from '../testing/duplicationFixtures.js';
import { duplicationCounts, duplicationSummaryLine, failingSurvivors } from './duplication.js';

const LIB: PartlyMeasuredFile = { path: 'src/lib.rs', errorLine: 2, skippedUnits: 1 };
const OTHER: PartlyMeasuredFile = { path: 'src/other.rs', errorLine: 7, skippedUnits: 0 };

/** A measured delta whose after row read `partialFiles` in part, holding one old duplicate group. */
function deltaReading(partialFiles: PartlyMeasuredFile[]): RunDelta {
    const delta = deltaWith([dupFinding({ lineage: 'persisting', name: 'sum', members: [['src/x.rs', 1], ['src/y.rs', 1]] })]);
    delta.dimensions[0]!.measuredBy = [{
        tool: 'duplicates', version: 'duplicates@14', status: 'ok', side: 'after', languages: ['rust'], syntaxBound: true, partialFiles,
    }];
    return delta;
}

describe('a touched file measured only in part (review regression, MED 2)', () => {
    it('regression: is named in the summary line, and the gate still passes', () => {
        const c = duplicationCounts(deltaReading([LIB, OTHER]), ['src/lib.rs', 'src/z.rs']);
        expect(c.partialInScope).toEqual(['src/lib.rs']);
        expect(duplicationSummaryLine(c)).toContain(' Partly measured: 2 file(s). Partly measured in scope: src/lib.rs.');
        expect(failingSurvivors(c, false)).toEqual([]);
        expect(failingSurvivors(c, true)).toEqual([]);
    });

    it('regression: a session path spelled with ./ still matches', () => {
        expect(duplicationCounts(deltaReading([LIB]), ['./src/lib.rs']).partialInScope).toEqual(['src/lib.rs']);
    });

    it('regression: absent, and the line has no scope note, when no partly measured file is touched', () => {
        const c = duplicationCounts(deltaReading([OTHER]), ['src/lib.rs']);
        expect(c.partialInScope).toBeUndefined();
        expect(duplicationSummaryLine(c)).not.toContain('in scope');
    });

    it('regression: absent without a touched scope (the whole-tree count already says how many)', () => {
        expect(duplicationCounts(deltaReading([LIB])).partialInScope).toBeUndefined();
    });
});
