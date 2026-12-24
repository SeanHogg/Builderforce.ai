import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../contract.js';
import { deltaWith } from '../testing/duplicationFixtures.js';
import { analyzerTier } from './analyzers.js';
import { duplicationCounts, duplicationSummaryLine } from './duplication.js';

/** A measured delta whose duplicates row names the languages it measured. */
function measuredIn(languages?: string[]): RunDelta {
    const delta = deltaWith([]);
    delta.dimensions[0]!.measuredBy = [{ tool: 'duplicates', version: 'duplicates@12', status: 'ok', ...(languages ? { languages } : {}) }];
    return delta;
}

const BASE = 'Duplicate implementations in measured packages: 0 → 0 (touched files 0 → 0); copy-paste clones 0 → 0; unused exports 0 → 0; unused files 0 → 0.';

describe('the languages a duplicate measurement covered', () => {
    it('are read from the duplicates row and named in the summary line', () => {
        const counts = duplicationCounts(measuredIn(['js', 'rust', 'python']));
        expect(counts.languages).toEqual(['js', 'rust', 'python']);
        expect(duplicationSummaryLine(counts)).toBe(`${BASE} Languages measured: JS/TS, rust, python.`);
    });

    it('regression: a JS/TS-only measurement says so, never a silent zero for the other languages', () => {
        expect(duplicationSummaryLine(duplicationCounts(measuredIn(['js'])))).toBe(`${BASE} Languages measured: JS/TS only (no tree-sitter port bound).`);
    });

    it('leave the line unchanged when the analyzer did not say', () => {
        const counts = duplicationCounts(measuredIn());
        expect(counts.languages).toBeUndefined();
        expect(duplicationSummaryLine(counts)).toBe(BASE);
    });

    it('travel from the analyzer result onto its measuredBy row', async () => {
        const row = {
            tool: 'duplicates', sides: 'both' as const,
            kinds: { 'duplicate-implementation': { dimension: 'ilities.maintainability' as const, version: 1 } },
        };
        const analyze = async (_side: 'before' | 'after', tool: string) =>
            ({ tool, version: 'duplicates@12', status: 'ok' as const, languages: ['js', 'rust'], findings: [] });
        const tier = await analyzerTier([row as never], { analyze } as never, {} as never, { staticIds: new Set(), blocking: new Set() } as never);
        const measuredBy = tier.contributions.flatMap((c) => c.measuredBy);
        expect(measuredBy.find((m) => m.tool === 'duplicates' && m.status === 'ok')?.languages).toEqual(['js', 'rust']);
    });
});
