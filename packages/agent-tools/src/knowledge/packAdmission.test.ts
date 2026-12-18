/**
 * MEM-04 / MEM-13: a portable pack is admitted before it is installed — compatible manifest version, rows only of its
 * declared root, no path with a way out — and `installablePack` checks it BEFORE it rebases (so a replace never starts).
 */
import { describe, expect, it } from 'vitest';
import type { StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import { PackAdmissionError, assertPackAdmissible, packAdmissionProblems } from './packAdmission.js';
import { installablePack } from './packInstall.js';
import { isPackPath, isSafeRelative } from './packKeyGuard.js';
import { packFromSnapshot, type PackSnapshot, type PortableKnowledgePack } from './portablePack.js';
import { isWellFormedPackRootId } from './rootId.js';

type Entry = PackSnapshot['extracted'][string][number];
const ROOT = 'vscode:docs-1';
const entry = (sourceRef: string, hash = 'h1'): Entry => ({ sourceRef: sourceRef as Entry['sourceRef'], sourceHash: hash, nodes: [], edges: [], keys: [] });
const fact = (key: string, paths: string[]): StoredFact => ({ key, content: `fact ${key}`, source: 'review', importance: 0.5, origin: 'model', fileAnchors: paths.map((path) => ({ path })) });

function pack(over: Partial<PackSnapshot> = {}, rootId = ROOT): PortableKnowledgePack {
    return packFromSnapshot({
        name: 'docs', rootId, title: 'Docs', now: () => '2026-12-18T00:00:00.000Z',
        snapshot: {
            version: 1,
            scopes: [{ rootId, title: 'Docs', packs: ['docs'] }],
            facts: { [rootId]: [fact('claim:a', ['a.md'])] },
            relations: { [rootId]: [] },
            extracted: { h1: [entry(`src:${rootId}::a.md`), entry(`src:${rootId}::a.md#a/intro`)] },
            ...over,
        },
    });
}

describe('isSafeRelative / isPackPath — THE path rule (moved from the editor, unchanged)', () => {
    it('accepts root-relative names and refuses every way out', () => {
        for (const ok of ['a.ts', 'src/a.ts', 'app/[id]/page.tsx', 'dir\\file.ts', 'src/C#/a.cs']) expect(isSafeRelative(ok)).toBe(true);
        for (const bad of ['', '/etc/x', '\\x', '\\\\server\\share\\x', 'C:\\x', 'C:/x', 'src\\..\\..\\x', 'a/../../b', '..\\x', 'a\0b']) expect(isSafeRelative(bad)).toBe(false);
    });

    it('a pack path is also a clean key', () => {
        expect(isPackPath('src/a.ts')).toBe(true);
        expect(isPackPath('src/a\u0001.ts')).toBe(false);
        expect(isPackPath('../a.ts')).toBe(false);
    });
});

describe('packAdmissionProblems', () => {
    it('a pack of one root with safe paths is admitted', () => {
        expect(packAdmissionProblems(pack())).toEqual([]);
        expect(() => assertPackAdmissible(pack())).not.toThrow();
    });

    it('regression: an incompatible manifest version is refused, and nothing else is judged', () => {
        const future = { ...pack(), version: 2 } as unknown as PortableKnowledgePack;
        expect(packAdmissionProblems(future)).toEqual([{ code: 'incompatible_version', detail: 'version 2, expected 1' }]);
    });

    it('regression: a scope, fact list or extracted entry of an undeclared root is refused', () => {
        const p = pack({
            scopes: [{ rootId: ROOT, title: 'Docs', packs: [] }, { rootId: 'vscode:other', title: 'Other', packs: [] }],
            facts: { [ROOT]: [], 'vscode:other': [] },
            extracted: { h1: [entry('src:vscode:other::secret.md')] },
        });
        const codes = packAdmissionProblems(p).map((x) => x.code);
        expect(codes).toEqual(['undeclared_scope', 'undeclared_scope', 'undeclared_scope']);
    });

    it.each(['../../etc/passwd', '/home/me/.ssh/id_rsa', 'C:/Users/me/token.txt', '\\\\host\\share\\x'])('regression: a source path %s is refused as unsafe', (path) => {
        const p = pack({ extracted: { h1: [entry(`src:${ROOT}::${path}`)] } });
        expect(packAdmissionProblems(p)).toEqual([expect.objectContaining({ code: 'unsafe_path' })]);
    });

    it('regression: a fact anchored to a path with a way out is refused', () => {
        const p = pack({ facts: { [ROOT]: [fact('claim:x', ['../x.md'])] } });
        expect(packAdmissionProblems(p)).toEqual([expect.objectContaining({ code: 'unsafe_path' })]);
    });

    it('names every problem in the error', () => {
        const p = pack({ extracted: { h1: [entry(`src:${ROOT}::../a`), entry('src:elsewhere::b')] } });
        expect(() => assertPackAdmissible(p)).toThrow(PackAdmissionError);
        try { assertPackAdmissible(p); } catch (e) { expect((e as PackAdmissionError).problems).toHaveLength(2); }
    });
});

describe('installablePack', () => {
    it('rebases an admitted pack onto its pack: root with a scope titled like the pack', () => {
        const out = installablePack(pack());
        expect(isWellFormedPackRootId(out.rootId)).toBe(true);
        expect(out.snapshot.scopes[0]).toMatchObject({ rootId: out.rootId, title: 'Docs' });
        expect(Object.keys(out.snapshot.facts)).toEqual([out.rootId]);
        expect(packAdmissionProblems(out)).toEqual([]);
    });

    it('a repeated install of the same pack lands on the SAME root', () => {
        const once = installablePack(pack());
        expect(installablePack(pack()).rootId).toBe(once.rootId);
        expect(installablePack(once).rootId).toBe(once.rootId);
    });

    it('regression: a pack file that was never redacted (an older host, a hand edit) is redacted on install; its ids stay', () => {
        const token = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';
        const raw = pack();
        const unredacted: PortableKnowledgePack = { ...raw, snapshot: { ...raw.snapshot, facts: { [ROOT]: [{ ...fact('claim:a', ['a.md']), content: `export GITHUB_TOKEN=${token}` }] } } };
        const out = installablePack(unredacted);
        expect(JSON.stringify(out)).not.toContain(token);
        expect(Object.values(out.snapshot.facts)[0]!.map((f) => f.key)).toEqual(['claim:a']);
    });

    it('regression: a refused pack throws before anything is rebased', () => {
        expect(() => installablePack(pack({ extracted: { h1: [entry(`src:${ROOT}::../x`)] } }))).toThrow(PackAdmissionError);
    });
});
