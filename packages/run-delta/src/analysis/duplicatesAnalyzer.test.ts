import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import { ANALYZER_TOOLS, DUPLICATE_KIND } from '../registry/analyzers.js';
import { DETECTOR_VERSION } from '@builderforce/code/duplicates';
import {
    DUPLICATES_VERSION, duplicatesAnalyze, MAX_DUPLICATE_FILE_BYTES, memberIdentities, memoryFingerprintCache,
    type FingerprintCache, type SideTree,
} from './duplicatesAnalyzer.js';

/** The native oxc parser: the parse port every host binds (the Worker binds oxc's wasm build of the same version). */
const parse = (path: string, source: string) => parseSync(path, source);

/** A function body well over the detector's minimum unit size. */
const body = (name: string): string => `export function ${name}(rows: number[], factor: number): number {
    let total = 0;
    for (const row of rows) {
        if (row > factor) {
            total += row * factor;
        } else if (row < 0) {
            total -= row;
        } else {
            total += 1;
        }
    }
    const average = rows.length > 0 ? total / rows.length : 0;
    return Math.round(average * 100) / 100 + factor * rows.length - total;
}
`;

type Files = Record<string, string>;

function treeOf(before: Files, after: Files, reads: string[] = []): SideTree {
    const pick = (side: 'before' | 'after') => (side === 'before' ? before : after);
    return {
        list: async (side) => Object.keys(pick(side)).sort(),
        read: async (side, path) => { reads.push(`${side}:${path}`); return pick(side)[path] ?? null; },
    };
}

const BEFORE: Files = { 'src/old.ts': body('computeScore'), 'src/shared.ts': 'export const k = 1;\n' };
const AFTER: Files = { 'src/old.ts': body('computeScore'), 'src/shared.ts': body('computeScore') };

describe('duplicatesAnalyze', () => {
    it('reports an old copy surviving beside a new shared helper as an error finding on the after side', async () => {
        const analyze = duplicatesAnalyze(treeOf(BEFORE, AFTER), { dirs: [''], parse });
        const after = await analyze('after', ANALYZER_TOOLS.duplicates);
        expect(after.status).toBe('ok');
        expect(after.version).toBe(DUPLICATES_VERSION);
        expect(after.findings).toHaveLength(1);
        const f = after.findings[0]!;
        expect(f.kind).toBe(DUPLICATE_KIND);
        expect(f.severity).toBe('error');
        expect(f.identity.members).toEqual(['src/old.ts#computeScore', 'src/shared.ts#computeScore']);
        expect(f.evidence.map((e) => [e.side, e.path])).toEqual([['after', 'src/old.ts'], ['after', 'src/shared.ts']]);
        expect((await analyze('before', ANALYZER_TOOLS.duplicates)).findings).toEqual([]);
    });

    it('skips tools it does not own, without throwing', async () => {
        const r = await duplicatesAnalyze(treeOf({}, {}), { dirs: [''], parse })('after', 'knip');
        expect([r.status, r.reason]).toEqual(['skipped', 'not-bound']);
    });

    it('a cache hit skips re-fingerprinting the same content', async () => {
        const store = new Map<string, Parameters<FingerprintCache['set']>[1]>();
        let sets = 0;
        const cache: FingerprintCache = { get: async (k) => store.get(k), set: async (k, v) => { sets += 1; store.set(k, v); } };
        const analyze = duplicatesAnalyze(treeOf(AFTER, AFTER), { dirs: [''], parse, cache });
        const first = await analyze('after', ANALYZER_TOOLS.duplicates);
        const setsAfterFirst = sets;
        expect(setsAfterFirst).toBe(1);
        const second = await analyze('before', ANALYZER_TOOLS.duplicates);
        expect(sets).toBe(setsAfterFirst);
        expect(second.findings.map((f) => f.params)).toEqual(first.findings.map((f) => f.params));
    });

    it('an aborted signal is a failed run with reason timeout, never an empty success', async () => {
        const controller = new AbortController();
        controller.abort();
        const r = await duplicatesAnalyze(treeOf(BEFORE, AFTER), { dirs: [''], parse, signal: controller.signal })('after', ANALYZER_TOOLS.duplicates);
        expect([r.status, r.reason, r.findings]).toEqual(['failed', 'timeout', []]);
    });

    it('a failing tree is a failed run', async () => {
        const broken: SideTree = { list: async () => { throw new Error('disk gone'); }, read: async () => null };
        const r = await duplicatesAnalyze(broken, { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        expect(r.status).toBe('failed');
    });

    it('regression: the same two trees give identical findings regardless of host', async () => {
        const hostA = treeOf(BEFORE, AFTER);
        const hostB: SideTree = {
            list: async (side) => [...(await hostA.list(side, [''])) ].reverse(),
            read: (side, path) => hostA.read(side, path),
        };
        const a = await duplicatesAnalyze(hostA, { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        const b = await duplicatesAnalyze(hostB, { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        expect(b).toEqual(a);
    });
});

describe('duplicatesAnalyze (gate fixes)', () => {
    it('regression: a failed measurement reports its cause to onError and is still a failed run', async () => {
        const errors: unknown[] = [];
        const broken: SideTree = { list: async () => { throw new Error('disk gone'); }, read: async () => null };
        const r = await duplicatesAnalyze(broken, { dirs: [''], parse, onError: (e) => errors.push(e) })('after', ANALYZER_TOOLS.duplicates);
        expect(r.status).toBe('failed');
        expect(errors).toHaveLength(1);
        expect((errors[0] as Error).message).toBe('disk gone');
    });

    it('regression: files the tree lists that are not duplicate candidates are never read', async () => {
        const reads: string[] = [];
        const files: Files = {
            'src/a.ts': body('computeScore'), 'src/types.d.ts': body('computeScore'), 'node_modules/x/index.js': body('computeScore'),
            'dist/a.js': body('computeScore'), 'README.md': body('computeScore'),
        };
        const r = await duplicatesAnalyze(treeOf({}, files, reads), { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        expect(r.findings).toEqual([]);
        expect(reads).toEqual(['after:src/a.ts']);
    });

    it('regression: a group that gains a copy is a different identity (same anchor), so memory reads it changed, not persisting', async () => {
        const two = await duplicatesAnalyze(treeOf({}, { 'src/a.ts': body('f'), 'src/b.ts': body('f') }), { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        const three = await duplicatesAnalyze(treeOf({}, { 'src/a.ts': body('f'), 'src/b.ts': body('f'), 'src/c.ts': body('f') }), { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        const [a, b] = [two.findings[0]!.identity, three.findings[0]!.identity];
        expect(a.id).not.toBe(b.id);
        expect(a.anchor).toBe(b.anchor);
        expect(b.members).toEqual(['src/a.ts#f', 'src/b.ts#f', 'src/c.ts#f']);
    });

    it('regression: a third copy inside a file that already holds one changes the identity (members carry an occurrence index)', async () => {
        const second = `${body('f')}\n${body('f').replace('f(', 'g(')}`;
        const one = await duplicatesAnalyze(treeOf({}, { 'src/a.ts': body('f'), 'src/b.ts': body('f') }), { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        const two = await duplicatesAnalyze(treeOf({}, { 'src/a.ts': second, 'src/b.ts': body('f') }), { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        expect(two.findings[0]!.identity.members.length).toBeGreaterThan(one.findings[0]!.identity.members.length);
        expect(two.findings[0]!.identity.id).not.toBe(one.findings[0]!.identity.id);
        expect(two.findings[0]!.identity.anchor).toBe(one.findings[0]!.identity.anchor);
    });

    it('memberIdentities numbers a repeated name within one file', () => {
        const at = (path: string, name: string, startLine: number) => ({ path, name, startLine, endLine: startLine + 5 });
        expect(memberIdentities([at('a.ts', 'f', 1), at('a.ts', 'f', 20), at('b.ts', 'f', 1)])).toEqual(['a.ts#f', 'a.ts#f~2', 'b.ts#f']);
    });

    it('regression: a file over MAX_DUPLICATE_FILE_BYTES is skipped on every host', async () => {
        const big = `${body('f')}\n// ${'x'.repeat(MAX_DUPLICATE_FILE_BYTES)}\n`;
        const r = await duplicatesAnalyze(treeOf({}, { 'src/a.ts': big, 'src/b.ts': body('f') }), { dirs: [''], parse })('after', ANALYZER_TOOLS.duplicates);
        expect(r.status).toBe('ok');
        expect(r.findings).toEqual([]);
    });

    it('memoryFingerprintCache stores and returns a fingerprint and evicts beyond its limit', async () => {
        const cache = memoryFingerprintCache(1);
        const fp = (path: string) => ({ path, contentHash: path, units: [] });
        await cache.set('a', fp('a'));
        await cache.set('b', fp('b'));
        expect(await cache.get('a')).toBeUndefined();
        expect((await cache.get('b'))?.path).toBe('b');
    });

    it('regression: a file the parser rejects is not measured, is reported on every measurement, and is never cached', async () => {
        const sets: string[] = [];
        const store = memoryFingerprintCache();
        const cache: FingerprintCache = { get: store.get, set: async (k, fp) => { sets.push(k); await store.set(k, fp); } };
        const errors: unknown[] = [];
        const files: Files = { 'src/a.ts': body('f'), 'src/b.ts': body('f'), 'src/bad.ts': `${body('f')}\nconst = ;\n` };
        const analyze = duplicatesAnalyze(treeOf({}, files), { dirs: [''], parse, cache, onError: (e) => errors.push(e) });
        const first = await analyze('after', ANALYZER_TOOLS.duplicates);
        expect(first.status).toBe('ok');
        expect(first.findings[0]!.params).toMatchObject({ members: 2 }); // bad.ts contributes no copy
        expect(errors).toHaveLength(1);
        expect(sets).toHaveLength(1); // a.ts and b.ts share one content hash; bad.ts is never stored
        await analyze('after', ANALYZER_TOOLS.duplicates);
        expect(errors).toHaveLength(2);
        expect(sets).toHaveLength(1);
    });

    it('regression: the cache version derives from the detector version', () => {
        expect(DUPLICATES_VERSION).toBe(`duplicates@${DETECTOR_VERSION}`);
    });

    it('hashes content once: the cache key is the content hash plus the version', async () => {
        const keys: string[] = [];
        const cache: FingerprintCache = { get: async (k) => { keys.push(k); return undefined; }, set: async () => undefined };
        await duplicatesAnalyze(treeOf({}, { 'src/a.ts': body('f') }), { dirs: [''], parse, cache })('after', ANALYZER_TOOLS.duplicates);
        expect(keys).toHaveLength(1);
        expect(keys[0]!.endsWith(`:${DUPLICATES_VERSION}`)).toBe(true);
    });
});
