import { duplicateSyntaxPort } from '@builderforce/code/parse/node';
import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../contract.js';
import { duplicationCounts, duplicationSummaryLine } from '../engine/duplication.js';
import { ANALYZER_TOOLS } from '../registry/analyzers.js';
import { deltaWith } from '../testing/duplicationFixtures.js';
import { duplicatesAnalyze, type SideTree } from './duplicatesAnalyzer.js';

const parse = (path: string, source: string) => parseSync(path, source);
const treeOf = (files: Record<string, string>): SideTree => ({ list: async () => Object.keys(files).sort(), read: async (_s, p) => files[p] ?? null });
const rust = 'pub fn total(rows: &[u32]) -> u32 {\n    rows.iter().sum()\n}\n';

function measuredIn(rows: { languages: string[]; languagesWithFiles?: string[] }[]): RunDelta {
    const delta = deltaWith([]);
    delta.dimensions[0]!.measuredBy = rows.map((r, i) => ({ tool: 'duplicates', version: 'duplicates@13', status: 'ok' as const, side: i === 0 ? 'before' as const : 'after' as const, ...r }));
    return delta;
}

const BASE = 'Duplicate implementations in measured packages: 0 → 0 (touched files 0 → 0); copy-paste clones 0 → 0; unused exports 0 → 0; unused files 0 → 0.';

describe('a language with no files is not claimed as measured (review regression, MED 6)', () => {
    it('regression: a Rust-only tree with the port bound names only rust as having measured files', async () => {
        const r = await duplicatesAnalyze(treeOf({ 'src/a.rs': rust }), { dirs: [''], parse, syntax: duplicateSyntaxPort() })('after', ANALYZER_TOOLS.duplicates);
        expect(r.languagesWithFiles).toEqual(['rust']);
    });

    it('regression: the summary names only the languages with a measured file, from either side', () => {
        const c = duplicationCounts(measuredIn([
            { languages: ['js', 'rust', 'python', 'go'], languagesWithFiles: ['rust'] },
            { languages: ['js', 'rust', 'python', 'go'], languagesWithFiles: ['go'] },
        ]));
        expect(c.languagesWithFiles).toEqual(['rust', 'go']);
        expect(duplicationSummaryLine(c)).toBe(`${BASE} Languages measured: rust, go.`);
    });

    it('regression: says so when no candidate file was measured at all', () => {
        const c = duplicationCounts(measuredIn([{ languages: ['js', 'rust'], languagesWithFiles: [] }]));
        expect(duplicationSummaryLine(c)).toBe(`${BASE} Languages measured: none (no candidate file).`);
    });
});
