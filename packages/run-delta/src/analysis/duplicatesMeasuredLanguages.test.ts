import { duplicateSyntaxPort } from '@builderforce/code/parse/node';
import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import { ANALYZER_TOOLS } from '../registry/analyzers.js';
import { duplicatesAnalyze, type SideTree } from './duplicatesAnalyzer.js';

const parse = (path: string, source: string) => parseSync(path, source);
const syntax = duplicateSyntaxPort();
const treeOf = (files: Record<string, string>): SideTree => ({ list: async () => Object.keys(files).sort(), read: async (_s, p) => files[p] ?? null });
const analyzeAfter = (files: Record<string, string>, bound: boolean) =>
    duplicatesAnalyze(treeOf(files), { dirs: [''], parse, ...(bound ? { syntax } : {}), onError: () => {} })('after', ANALYZER_TOOLS.duplicates);

/** A Rust function well over the detector's minimum unit size. */
const rust = (name: string): string => `pub fn ${name}(rows: &[u32], factor: u32) -> u32 {
    let mut total = 0;
    for row in rows.iter() {
        if *row > factor { total += row * factor; } else if *row == 0 { total -= 1; } else { total += 1; }
    }
    let average = if rows.is_empty() { 0 } else { total / rows.len() as u32 };
    average * 100 + factor * rows.len() as u32 - total
}
`;

/** The repack.rs shape: the 0.1.13 Rust grammar reads the multi-line inner attribute as an ERROR outside every unit. */
// An ERROR outside any unit (a stray token run), then a clean function: the file is partly measured.
const PARTIAL_RUST = `@@@ ;\n\n${rust('sum_rows')}`;

describe('the languages a duplicates result names: each had a measured file (review regression, MED 2)', () => {
    it('regression: a Rust-only tree with the port bound names rust alone, never every bound language', async () => {
        const r = await analyzeAfter({ 'src/a.rs': rust('sum_rows') }, true);
        expect(r.languages).toEqual(['rust']);
        expect(r.syntaxBound).toBe(true);
    });

    it('regression: a partly measured file counts as measured', async () => {
        const r = await analyzeAfter({ 'src/lib.rs': PARTIAL_RUST, 'main.py': 'x = 1\n' }, true);
        expect(r.languages).toEqual(['rust', 'python']);
    });

    it('regression: a host without the port names no language it has no file of, and does not claim the port', async () => {
        const r = await analyzeAfter({ 'src/a.rs': rust('sum_rows') }, false);
        expect(r.languages).toEqual([]);
        expect(r.syntaxBound).toBeUndefined();
    });
});

describe('partly measured files reach the result (review regression, MED 1)', () => {
    it('regression: a file whose error lies outside every unit is listed, its skipped count marked a lower bound', async () => {
        const r = await analyzeAfter({ 'src/lib.rs': PARTIAL_RUST, 'src/ok.rs': rust('fold_items') }, true);
        expect(r.partialFiles).toEqual([{ path: 'src/lib.rs', errorLine: 1, skippedUnits: 0, lowerBound: true }]);
    });

    it('regression: absent when every file parsed cleanly', async () => {
        const r = await analyzeAfter({ 'src/ok.rs': rust('fold_items') }, true);
        expect(r.partialFiles).toBeUndefined();
    });
});
