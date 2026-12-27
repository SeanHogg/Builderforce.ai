import { duplicateSyntaxPort } from '@builderforce/code/parse/node';
import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import { LANGUAGES_CLAIM, type AnalyzerResult } from '../contract.js';
import { runOf } from '../engine/analyzers.js';
import { duplicationCounts, duplicationSummaryLine } from '../engine/duplication.js';
import { ANALYZER_TOOLS } from '../registry/analyzers.js';
import { deltaWith } from '../testing/duplicationFixtures.js';
import { duplicatesAnalyze, type SideTree } from './duplicatesAnalyzer.js';

const parse = (path: string, source: string) => parseSync(path, source);
const syntax = duplicateSyntaxPort();
const treeOf = (files: Record<string, string>): SideTree => ({ list: async () => Object.keys(files).sort(), read: async (_s, p) => files[p] ?? null });
const analyze = (files: Record<string, string>, bound: boolean, side: 'before' | 'after' = 'after') =>
    duplicatesAnalyze(treeOf(files), { dirs: [''], parse, ...(bound ? { syntax } : {}), onError: () => {} })(side, ANALYZER_TOOLS.duplicates);

const RUST = 'pub fn sum_rows(rows: &[u32]) -> u32 {\n    rows.iter().sum()\n}\n';
/** A function the unit extractor finds, then a syntax error: oxc rejects the file, so it contributes nothing and is unmeasured. */
const BROKEN_JS = `export function sumRows(rows, factor) {
    let total = 0;
    for (const row of rows) {
        if (row > factor) { total += row * factor; } else if (row === 0) { total -= 1; } else { total += 1; }
    }
    return total * 100 + factor * rows.length - total;
}
const = ;
`;

/** The summary line two analyzer results give, as the engine reads them from a delta's `measuredBy` rows. */
function lineOf(before: AnalyzerResult, after: AnalyzerResult): string {
    const delta = deltaWith([]);
    // The engine's own row writer, so every field a result carries (the claim marker included) reaches the row.
    delta.dimensions[0]!.measuredBy = [runOf(before, 'before'), runOf(after, 'after')];
    return duplicationSummaryLine(duplicationCounts(delta));
}

describe('JS/TS is claimed only when a JS/TS file was measured (review regression, MED 1)', () => {
    it('regression: a bound host measuring a tree with no JS/TS file does not claim js', async () => {
        const r = await analyze({ 'src/a.rs': RUST }, true);
        expect(r.languages).toEqual(['rust']);
    });

    it('regression: a bound host claims js once a JS/TS file is measured', async () => {
        const r = await analyze({ 'src/a.rs': RUST, 'src/a.ts': 'export const k = 1;\n' }, true);
        expect(r.languages).toEqual(['js', 'rust']);
    });

    it('regression: an unbound host on a tree with no JS/TS file claims nothing, and the line says no port was bound (L6)', async () => {
        const r = await analyze({ 'src/a.rs': RUST }, false);
        expect(r.languages).toEqual([]);
        expect(r.syntaxBound).toBeUndefined();
        expect(lineOf(r, r)).toContain(' Languages measured: none (no tree-sitter port bound).');
    });

    it('regression: an unbound host claims js once a JS/TS file is measured, and still says no port was bound (L6)', async () => {
        const r = await analyze({ 'src/a.rs': RUST, 'src/a.ts': 'export const k = 1;\n' }, false);
        expect(r.languages).toEqual(['js']);
        expect(r.syntaxBound).toBeUndefined();
        expect(lineOf(r, r)).toContain(' Languages measured: JS/TS only (no tree-sitter port bound).');
    });

    it('regression: every ok result is marked with the claim version, bound or not (L-d)', async () => {
        expect((await analyze({ 'src/a.ts': 'export const k = 1;\n' }, false)).languagesClaim).toBe(LANGUAGES_CLAIM);
        expect((await analyze({ 'src/a.rs': RUST }, true)).languagesClaim).toBe(LANGUAGES_CLAIM);
    });

    it('regression: a marked unbound js claim is proof that hides the other side\'s "JS/TS not measured" (L-d)', async () => {
        const before = await analyze({ 'src/a.ts': 'export const k = 1;\n' }, false, 'before');
        const after = await analyze({ 'src/a.rs': RUST, 'src/b.ts': BROKEN_JS }, true);
        expect(after.unmeasuredLanguages).toEqual(['js']);
        const line = lineOf(before, after);
        expect(line).toContain(' Languages measured: JS/TS, rust.');
        expect(line).not.toContain('Not measured');
    });

    it('regression: a real "JS/TS not measured" on one side is not hidden by the other side having no JS/TS file', async () => {
        const before = await analyze({ 'src/a.rs': RUST }, true, 'before');
        const after = await analyze({ 'src/a.rs': RUST, 'src/b.ts': BROKEN_JS }, true);
        expect(before.languages).toEqual(['rust']);
        expect(after.unmeasuredLanguages).toEqual(['js']);
        expect(lineOf(before, after)).toContain(' Languages measured: rust. Not measured: JS/TS (parse failed or grammar did not load).');
    });

    it('regression: nor by an unbound side that measured no JS/TS file', async () => {
        const before = await analyze({ 'src/a.rs': RUST }, false, 'before');
        const after = await analyze({ 'src/b.ts': BROKEN_JS }, false);
        expect(lineOf(before, after)).toContain(' Languages measured: none (no tree-sitter port bound). Not measured: JS/TS (parse failed or grammar did not load).');
    });
});

describe('every JS/TS file failing with nothing else measured (review regression, LOW 11)', () => {
    it('regression: the line says none measured and names JS/TS not measured, never "no candidate file"', async () => {
        const r = await analyze({ 'src/b.ts': BROKEN_JS }, true);
        expect(r.languages).toEqual([]);
        expect(r.unmeasuredLanguages).toEqual(['js']);
        const line = lineOf(r, r);
        expect(line).toContain(' Languages measured: none. Not measured: JS/TS (parse failed or grammar did not load).');
        expect(line).not.toContain('no candidate file');
    });

    it('regression: a bound tree with no candidate file at all still says so', async () => {
        const r = await analyze({ 'README.md': '# hi\n' }, true);
        expect(r.languages).toEqual([]);
        expect(lineOf(r, r)).toContain(' Languages measured: none (no candidate file).');
    });
});
