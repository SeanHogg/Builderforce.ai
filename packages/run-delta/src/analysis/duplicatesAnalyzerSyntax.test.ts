import { duplicateSyntaxPort } from '@builderforce/code/parse/node';
import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import { ANALYZER_TOOLS } from '../registry/analyzers.js';
import { duplicatesAnalyze, measuredLanguages, type FingerprintCache, type SideTree } from './duplicatesAnalyzer.js';

const parse = (path: string, source: string) => parseSync(path, source);
const syntax = duplicateSyntaxPort();

/** A Rust function well over the detector's minimum unit size, renameable. */
const rust = (name: string, list: string): string => `pub fn ${name}(${list}: &[u32], factor: u32) -> u32 {
    let mut total = 0;
    for row in ${list}.iter() {
        if *row > factor {
            total += row * factor;
        } else if *row == 0 {
            total -= 1;
        } else {
            total += 1;
        }
    }
    let average = if ${list}.is_empty() { 0 } else { total / ${list}.len() as u32 };
    average * 100 + factor * ${list}.len() as u32 - total
}
`;

const treeOf = (files: Record<string, string>): SideTree => ({
    list: async () => Object.keys(files).sort(),
    read: async (_side, path) => files[path] ?? null,
});

describe('duplicatesAnalyze with the tree-sitter port', () => {
    it('measures Rust when the host binds the port, and names every language it measured', async () => {
        const r = await duplicatesAnalyze(treeOf({ 'src/a.rs': rust('sum_rows', 'rows'), 'src/b.rs': rust('fold_items', 'items') }), { dirs: [''], parse, syntax })(
            'after', ANALYZER_TOOLS.duplicates,
        );
        expect(r.status).toBe('ok');
        expect(r.languages).toEqual(expect.arrayContaining(['js', 'rust', 'python', 'go']));
        expect(r.findings.map((f) => [f.params.match, f.identity.members])).toEqual([['exact', ['src/a.rs#sum_rows', 'src/b.rs#fold_items']]]);
    });

    it('regression: a host without the port measures JS/TS only and SAYS so (never a silent zero for Rust)', async () => {
        const r = await duplicatesAnalyze(treeOf({ 'src/a.rs': rust('sum_rows', 'rows'), 'src/b.rs': rust('fold_items', 'items') }), { dirs: [''], parse })(
            'after', ANALYZER_TOOLS.duplicates,
        );
        expect([r.status, r.languages, r.findings]).toEqual(['ok', ['js'], []]);
        expect(measuredLanguages({})).toEqual(['js']);
    });

    it('reports a Rust file the parser rejects and never caches its fingerprint', async () => {
        const store = new Map<string, unknown>();
        const cache: FingerprintCache = { get: async (k) => store.get(k) as never, set: async (k, v) => { store.set(k, v); } };
        const errors: unknown[] = [];
        const files = { 'src/bad.rs': 'pub fn broken( {\n', 'src/a.rs': rust('sum_rows', 'rows') };
        const analyze = duplicatesAnalyze(treeOf(files), { dirs: [''], parse, syntax, cache, onError: (e) => errors.push(e) });
        await analyze('after', ANALYZER_TOOLS.duplicates);
        await analyze('before', ANALYZER_TOOLS.duplicates);
        expect(errors.map(String).filter((e) => e.includes('src/bad.rs: not measured'))).toHaveLength(2);
        expect(store.size).toBe(1);
    });
});

describe('the languages a result claims (review regression)', () => {
    it('regression: a language whose grammar never loaded is not claimed as measured', async () => {
        const noGrammar = (async () => undefined) as unknown as Parameters<typeof duplicatesAnalyze>[1]['syntax'];
        const r = await duplicatesAnalyze(treeOf({ 'src/a.rs': rust('sum_rows', 'rows') }), { dirs: [''], parse, syntax: noGrammar, onError: () => {} })(
            'after', ANALYZER_TOOLS.duplicates,
        );
        expect(r.status).toBe('ok');
        expect(r.languages).not.toContain('rust');
        expect(r.languages).toEqual(expect.arrayContaining(['js', 'python']));
    });
});
