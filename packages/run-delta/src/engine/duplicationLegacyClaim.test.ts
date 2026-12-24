import { describe, expect, it } from 'vitest';
import { LANGUAGES_CLAIM, type MeasuredBy } from '../contract.js';
import { deltaWith } from '../testing/duplicationFixtures.js';
import { duplicationCounts, duplicationSummaryLine } from './duplication.js';
import { measurementOf } from './duplicationMeasured.js';

const BOUND_AFTER: MeasuredBy = {
    tool: 'duplicates', version: 'duplicates@16', status: 'ok', side: 'after', languages: ['rust'], syntaxBound: true, unmeasuredLanguages: ['js'],
};
/** An unbound before row naming `['js']`: from a host at ≤ v15 (no marker) it is a floor; marked, it is proof. */
const unboundBefore = (marked: boolean): MeasuredBy => ({
    tool: 'duplicates', version: marked ? 'duplicates@16' : 'duplicates@15', status: 'ok', side: 'before', languages: ['js'],
    ...(marked ? { languagesClaim: LANGUAGES_CLAIM } : {}),
});

const lineOf = (rows: MeasuredBy[]): string => {
    const delta = deltaWith([]);
    delta.dimensions[0]!.measuredBy = rows;
    return duplicationSummaryLine(duplicationCounts(delta));
};

describe('a stored unbound row without the claim marker (review regression, L-d)', () => {
    it('regression: its js floor does not hide the other side\'s "JS/TS not measured"', () => {
        expect(measurementOf([unboundBefore(false), BOUND_AFTER]).unmeasuredLanguages).toEqual(['js']);
        expect(lineOf([unboundBefore(false), BOUND_AFTER])).toContain(' Languages measured: rust. Not measured: JS/TS (parse failed or grammar did not load).');
    });

    it('regression: is still listed when nothing contradicts it', () => {
        expect(measurementOf([unboundBefore(false)]).languages).toEqual(['js']);
        expect(lineOf([unboundBefore(false)])).toContain(' Languages measured: JS/TS only (no tree-sitter port bound).');
    });

    it('regression: a marked unbound row naming js counts as proof that JS/TS was measured', () => {
        const m = measurementOf([unboundBefore(true), BOUND_AFTER]);
        expect(m.unmeasuredLanguages).toBeUndefined();
        expect(m.languages).toEqual(['js', 'rust']);
        expect(lineOf([unboundBefore(true), BOUND_AFTER])).not.toContain('Not measured');
    });
});
