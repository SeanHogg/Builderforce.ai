import { describe, expect, it } from 'vitest';
import type { RuleInput, SideText } from '../../contract.js';
import { facts, type Files } from '../../testing/fixturePorts.js';
import { filePairs } from './files.js';
import { behaviourChanges, codeChanged, isImplementation, sameIgnoringWhitespace, statementsChanged } from './implementation.js';

/** A minimal rule input over two sides (only what `filePairs` reads). */
function input(before: Files, after: Files): RuleInput {
    const side = (files: Files) => new Map<string, SideText>(Object.entries(files)
        .filter((e): e is [string, string] => e[1] !== undefined).map(([path, text]) => [path, { path, text }]));
    const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    return {
        changed: paths.map((path) => ({
            path, attribution: 'run-modified-existing' as const,
            status: before[path] === undefined ? 'added' : after[path] === undefined ? 'deleted' : 'modified',
        })),
        before: side(before), after: side(after), registries: {} as RuleInput['registries'], runKind: 'standard', churn: new Map(),
        beforeFacts: facts(), afterFacts: facts(),
    } as RuleInput;
}
const pair = (before: string | undefined, after: string, path = 'src/a.ts') => filePairs(input({ [path]: before }, { [path]: after }))[0]!;

describe('implementation', () => {
    it('regression: sameIgnoringWhitespace ignores every whitespace run and nothing else', () => {
        expect(sameIgnoringWhitespace('a = 1;\n', 'a=1;')).toBe(true);
        expect(sameIgnoringWhitespace('a = 1;', 'a = 2;')).toBe(false);
        expect(sameIgnoringWhitespace('x'.repeat(70_000) + ' y', 'x'.repeat(70_000) + 'y\n')).toBe(true);
    });

    it('regression: an implementation is non-test JS/TS that declares runtime code', () => {
        expect(isImplementation(pair('', 'export const a = 1;\n'))).toBe(true);
        expect(isImplementation(pair('', 'export type T = 1;\n', 'src/t.ts'))).toBe(false);
        expect(isImplementation(pair('', 'export const a = 1;\n', 'src/a.test.ts'))).toBe(false);
        expect(isImplementation(pair('', 'export default {};\n', 'vite.config.ts'))).toBe(false);
    });

    it('regression: codeChanged ignores comments; statementsChanged also ignores static imports and re-exports', () => {
        const before = "import { b } from './b';\nexport const a = b;\n";
        const imports = "import { b } from './b';\nimport type { C } from './c';\nexport { d } from './d';\n// note\nexport const a = b;\n";
        const p = pair(before, imports);
        expect(isImplementation(p) && codeChanged(p)).toBe(true);
        expect(isImplementation(p) && statementsChanged(p)).toBe(false);
        const q = pair(before, "import { b } from './b';\nexport const a = b + 1;\n");
        expect(isImplementation(q) && statementsChanged(q)).toBe(true);
    });

    it('regression: a dynamic import is a statement, not wiring', () => {
        const p = pair('export const a = 1;\n', "export const a = 1;\nexport const l = () => import('./lazy');\n");
        expect(isImplementation(p) && statementsChanged(p)).toBe(true);
    });

    it('regression: behaviourChanges lists only implementations whose statements changed, new files included', () => {
        const changes = behaviourChanges(input(
            { 'src/a.ts': 'export const a = 1;\n', 'src/b.ts': 'export const b = 1;\n' },
            { 'src/a.ts': 'export const a = 1; // c\n', 'src/b.ts': 'export const b = 2;\n', 'src/c.ts': 'export const c = 1;\n' },
        ));
        expect(changes.map((p) => p.path)).toEqual(['src/b.ts', 'src/c.ts']);
    });
});
