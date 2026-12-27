import { describe, expect, it } from 'vitest';
import { checkGrounding, citedPaths, citedSymbols, groundingFixPrompt, MAX_GROUNDING_ISSUES_QUOTED, type GroundingSources } from './answerGrounding.js';

const FILES: Record<string, number> = { '/ws/src/a.ts': 20, '/ws/src/b.ts': 5 };
const sources = (symbols?: string[]): GroundingSources => ({
    resolveFiles: async (p) => Object.keys(FILES).filter((abs) => abs.endsWith(`/${p}`)),
    lineCount: async (abs) => FILES[abs] ?? 0,
    symbolKnown: (name) => (symbols ? symbols.includes(name) : undefined),
});
const opts = (touched: string[] = []) => ({ checkSymbols: true, checkBarePaths: false, touched: new Set(touched) });

describe('answer grounding', () => {
    it('reads citations with and without lines, not "Node.js" or host:port', () => {
        expect(citedPaths('See src/a.ts:3-4 and src/b.ts, Node.js, host.com:80')).toEqual([
            { path: 'src/a.ts', line: 3, endLine: 4 },
            { path: 'src/b.ts' },
        ]);
    });

    it('flags missing files and out-of-range lines', async () => {
        const r = await checkGrounding('src/a.ts:30 and src/gone.ts:1 and src/a.ts:2', sources(), opts());
        expect(r.issues.map((i) => [i.kind, i.ref])).toEqual([['line-out-of-range', 'src/a.ts:30'], ['missing-file', 'src/gone.ts:1']]);
    });

    it('accepts a file the run touched (created or deleted)', async () => {
        const r = await checkGrounding('src/new.ts:1', sources(), opts(['src/new.ts']));
        expect(r.issues).toEqual([]);
    });

    it('skips symbols in code fences and when the index is not ready', async () => {
        const text = '```ts\nconst `proposedName` = 1;\n```\nUses `knownThing` and `madeUpThing`.';
        expect(citedSymbols(text)).toEqual(['knownThing', 'madeUpThing']);
        expect((await checkGrounding(text, sources(['knownThing']), opts())).issues.map((i) => i.ref)).toEqual(['madeUpThing']);
        expect((await checkGrounding(text, sources(), opts())).issues).toEqual([]);
    });

    it('builds the repair prompt, capped, or null when clean', () => {
        expect(groundingFixPrompt({ checked: 1, issues: [] })).toBeNull();
        const issues = Array.from({ length: 12 }, (_, i) => ({ kind: 'missing-file' as const, ref: `x${i}.ts:1`, detail: 'file not found in the workspace' }));
        const prompt = groundingFixPrompt({ checked: 12, issues })!;
        expect(prompt.split('\n')).toHaveLength(MAX_GROUNDING_ISSUES_QUOTED + 1);
        expect(prompt).toContain('- x0.ts:1: file not found in the workspace');
    });
});
