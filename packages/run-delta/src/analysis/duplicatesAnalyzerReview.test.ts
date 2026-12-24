import { duplicateSyntaxPort } from '@builderforce/code/parse/node';
import type { DuplicateGroup, SyntaxParse } from '@builderforce/code/duplicates';
import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import { ANALYZER_TOOLS } from '../registry/analyzers.js';
import { duplicateFindings, duplicatesAnalyze, memoryFingerprintCache, type FingerprintCache, type SideTree } from './duplicatesAnalyzer.js';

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

/** A crate root the bundled Rust grammar reads only in part: a multi-line inner attribute it cannot parse, then clean functions. */
const PARTIAL_RUST = `#![cfg_attr(
    feature = "nightly",
    feature(portable_simd)
)]

${rust('sum_rows', 'rows')}
${rust('fold_items', 'items')}`;

function treeOf(files: Record<string, string>, reads: string[] = []): SideTree {
    return {
        list: async () => Object.keys(files).sort(),
        read: async (_side, path) => { reads.push(path); return files[path] ?? null; },
    };
}

const messages = (errors: unknown[]): string[] => errors.map((e) => (e instanceof Error ? e.message : String(e)));

describe('a partly measured file (review regression, HIGH 2)', () => {
    it('regression: is cached with its clean units and reported on every measurement, cache hits included', async () => {
        const store = memoryFingerprintCache();
        const stored: string[] = [];
        const cache: FingerprintCache = { get: store.get, set: async (k, fp) => { stored.push(k); await store.set(k, fp); } };
        const errors: unknown[] = [];
        const analyze = duplicatesAnalyze(treeOf({ 'src/lib.rs': PARTIAL_RUST }), { dirs: [''], parse, syntax, cache, onError: (e) => errors.push(e) });
        const after = await analyze('after', ANALYZER_TOOLS.duplicates);
        const before = await analyze('before', ANALYZER_TOOLS.duplicates);
        const partly = messages(errors).filter((m) => m.startsWith('src/lib.rs: partly measured'));
        expect(partly).toHaveLength(2);
        expect(partly[1]).toBe(partly[0]);
        expect(stored).toHaveLength(1);
        expect((await store.get(stored[0]!))?.partial).toBeDefined();
        for (const r of [after, before]) {
            expect(r.status).toBe('ok');
            expect(r.findings.map((f) => f.identity.members)).toEqual([['src/lib.rs#fold_items', 'src/lib.rs#sum_rows']]);
            expect(r.languages).toContain('rust');
            expect(r.unmeasuredLanguages).toBeUndefined();
        }
    });
});

describe('the languages a result claims (review regression, MED 6)', () => {
    it('regression: a language whose every file went unmeasured is named as unmeasured, never claimed', async () => {
        const noGrammar = (async () => undefined) as unknown as SyntaxParse;
        const r = await duplicatesAnalyze(treeOf({ 'src/a.rs': rust('sum_rows', 'rows'), 'src/a.ts': 'export const k = 1;\n' }), {
            dirs: [''], parse, syntax: noGrammar, onError: () => {},
        })('after', ANALYZER_TOOLS.duplicates);
        expect(r.status).toBe('ok');
        expect(r.languages).not.toContain('rust');
        expect(r.languages).toContain('js');
        expect(r.unmeasuredLanguages).toEqual(['rust']);
    });

    it('regression: one measured file keeps its language claimed even when another of its files failed', async () => {
        const r = await duplicatesAnalyze(treeOf({ 'src/bad.rs': 'pub fn broken( {\n', 'src/a.rs': rust('sum_rows', 'rows') }), {
            dirs: [''], parse, syntax, onError: () => {},
        })('after', ANALYZER_TOOLS.duplicates);
        expect(r.languages).toContain('rust');
        expect(r.unmeasuredLanguages).toBeUndefined();
    });
});

describe('test files (review regression, MED 7)', () => {
    it('regression: a test-path file is never read, so its parse error is never reported', async () => {
        const reads: string[] = [];
        const errors: unknown[] = [];
        const files = {
            'src/a.rs': rust('sum_rows', 'rows'), 'src/lib_test.rs': 'pub fn broken( {\n', 'tests/it.rs': 'pub fn broken( {\n', 'src/a.test.ts': 'const = ;\n',
        };
        const r = await duplicatesAnalyze(treeOf(files, reads), { dirs: [''], parse, syntax, onError: (e) => errors.push(e) })('after', ANALYZER_TOOLS.duplicates);
        expect(r.status).toBe('ok');
        expect(reads).toEqual(['src/a.rs']);
        expect(errors).toEqual([]);
    });
});

describe('the measurement loop yields (review regression, MED 8)', () => {
    it('regression: a timer scheduled before a slow measurement fires before it resolves', async () => {
        const files: Record<string, string> = { 'src/a.ts': 'export const a = 1;\n', 'src/b.ts': 'export const b = 2;\n', 'src/c.ts': 'export const c = 3;\n' };
        const slow: SideTree = {
            list: async () => Object.keys(files).sort(),
            read: async (_side, path) => {
                const until = Date.now() + 30;
                while (Date.now() < until) { /* a slow host read: the thread is busy */ }
                return files[path] ?? null;
            },
        };
        let fired = false;
        setTimeout(() => { fired = true; }, 0);
        const pending = duplicatesAnalyze(slow, { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        let firedBeforeResolve = false;
        await pending.then(() => { firedBeforeResolve = fired; });
        expect(firedBeforeResolve).toBe(true);
    });
});

describe('platform alternatives (review regression)', () => {
    it('regression: a platform-alternative group is an info finding naming its axis and alternatives', () => {
        const group: DuplicateGroup = {
            id: 'platform-alternative:x', match: 'platform-alternative', anchor: 'x', name: 'dot', lines: 12,
            members: [
                { path: 'src/arch/arm.rs', name: 'dot', startLine: 1, endLine: 12 },
                { path: 'src/arch/x86.rs', name: 'dot', startLine: 1, endLine: 12 },
            ],
            platform: { axis: 'arch', alternatives: ['arm', 'x86'] },
        } as DuplicateGroup;
        const [f] = duplicateFindings([group], 'after');
        expect(f!.severity).toBe('info');
        expect(f!.params).toMatchObject({ match: 'platform-alternative', platform: 'arch:arm,x86', members: 2 });
        const exact = duplicateFindings([{ ...group, id: 'exact:x', match: 'exact', platform: undefined }], 'after')[0]!;
        expect(exact.severity).toBe('error');
        expect(exact.params.platform).toBeUndefined();
    });
});
