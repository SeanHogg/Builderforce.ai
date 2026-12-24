import { describe, expect, it } from 'vitest';
import type { MeasuredBy, RunDelta } from '../contract.js';
import { deltaWith } from '../testing/duplicationFixtures.js';
import { analyzerTier } from './analyzers.js';
import { duplicationCounts, duplicationSummaryLine } from './duplication.js';

type Row = Pick<MeasuredBy, 'languages' | 'syntaxBound' | 'unmeasuredLanguages' | 'partialFiles'>;

/** A measured delta with one duplicates row per side. */
function measuredIn(rows: Row[]): RunDelta {
    const delta = deltaWith([]);
    delta.dimensions[0]!.measuredBy = rows.map((r, i) => ({
        tool: 'duplicates', version: 'duplicates@14', status: 'ok' as const, side: i === 0 ? 'before' as const : 'after' as const, ...r,
    }));
    return delta;
}

const BASE = 'Duplicate implementations in measured packages: 0 → 0 (touched files 0 → 0); copy-paste clones 0 → 0; unused exports 0 → 0; unused files 0 → 0.';

describe('the languages both sides measured (review regression, MED 2)', () => {
    it('regression: are the union of both rows, first seen first', () => {
        const c = duplicationCounts(measuredIn([
            { languages: ['js', 'rust'], syntaxBound: true },
            { languages: ['js', 'go'], syntaxBound: true },
        ]));
        expect(c.languages).toEqual(['js', 'rust', 'go']);
        expect(duplicationSummaryLine(c)).toBe(`${BASE} Languages measured: JS/TS, rust, go.`);
    });

    it('regression: a bound port that measured JS/TS alone never says no port was bound', () => {
        const c = duplicationCounts(measuredIn([{ languages: ['js'], syntaxBound: true }]));
        expect(c.syntaxBound).toBe(true);
        expect(duplicationSummaryLine(c)).toBe(`${BASE} Languages measured: JS/TS.`);
    });

    it('regression: a language unmeasured on one side but measured on the other is not named unmeasured', () => {
        const c = duplicationCounts(measuredIn([
            { languages: ['js'], syntaxBound: true, unmeasuredLanguages: ['rust', 'go'] },
            { languages: ['js', 'rust'], syntaxBound: true },
        ]));
        expect(c.unmeasuredLanguages).toEqual(['go']);
    });
});

const LIB = { path: 'src/lib.rs', errorLine: 2, skippedUnits: 0, lowerBound: true as const };

describe('partly measured files (review regression, MED 1)', () => {
    it('regression: are read from both rows, one per path, and counted in the summary line', () => {
        const c = duplicationCounts(measuredIn([
            { languages: ['js', 'rust'], syntaxBound: true, partialFiles: [LIB] },
            { languages: ['js', 'rust'], syntaxBound: true, partialFiles: [{ ...LIB, errorLine: 3 }, { path: 'src/b.rs', errorLine: 9, skippedUnits: 1 }] },
        ]));
        expect(c.partialFiles).toEqual([LIB, { path: 'src/b.rs', errorLine: 9, skippedUnits: 1 }]);
        expect(duplicationSummaryLine(c)).toBe(`${BASE} Languages measured: JS/TS, rust. Partly measured: 2 file(s).`);
    });

    it('regression: absent, and the line unchanged, when no file was partly measured', () => {
        const c = duplicationCounts(measuredIn([{ languages: ['js', 'rust'], syntaxBound: true, partialFiles: [] }]));
        expect(c.partialFiles).toBeUndefined();
        expect(duplicationSummaryLine(c)).toBe(`${BASE} Languages measured: JS/TS, rust.`);
    });

    it('regression: travel with syntaxBound from the analyzer result onto its measuredBy row', async () => {
        const row = {
            tool: 'duplicates', sides: 'both' as const,
            kinds: { 'duplicate-implementation': { dimension: 'ilities.maintainability' as const, version: 1 } },
        };
        const analyze = async (_side: 'before' | 'after', tool: string) =>
            ({ tool, version: 'duplicates@14', status: 'ok' as const, languages: ['js', 'rust'], syntaxBound: true as const, partialFiles: [LIB], findings: [] });
        const tier = await analyzerTier([row as never], { analyze } as never, {} as never, { staticIds: new Set(), blocking: new Set() } as never);
        const ok = tier.contributions.flatMap((c) => c.measuredBy).find((m) => m.tool === 'duplicates' && m.status === 'ok');
        expect(ok?.partialFiles).toEqual([LIB]);
        expect(ok?.syntaxBound).toBe(true);
    });
});
