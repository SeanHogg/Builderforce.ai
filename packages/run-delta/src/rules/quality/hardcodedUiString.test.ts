import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../../contract.js';
import { computeRunDelta } from '../../engine/computeRunDelta.js';
import { DEFAULT_REGISTRIES } from '../../registry/defaults.js';
import { defaultDimensionRegistry } from '../../registry/dimensions.js';
import { withOverrides } from '../../registry/overrides.js';
import { fixture, type Files } from '../../testing/fixturePorts.js';

async function run(before: Files, after: Files, overrides?: unknown): Promise<RunDelta> {
    const { registries } = withOverrides(DEFAULT_REGISTRIES, overrides);
    const { input, ports } = fixture(before, after);
    return computeRunDelta(input, defaultDimensionRegistry(registries), ports);
}
const introduced = (d: RunDelta) =>
    d.dimensions.flatMap((x) => x.findings).filter((f) => f.ruleId === 'hardcoded-ui-string' && f.lineage === 'introduced');

const F = 'frontend/src/components/Save.tsx';
const HARD = [
    'export function Save() {',
    '  return (',
    '    <form>',
    '      <input placeholder="Search projects" />',
    '      <Field label="Project name" />',
    '      <button>Save changes</button>',
    '    </form>',
    '  );',
    '}',
].join('\n');

describe('hardcoded-ui-string', () => {
    it('regression: flags JSX text and user-facing attribute literals, including label', async () => {
        const d = await run({ [F]: 'export {};\n' }, { [F]: HARD });
        const byLine = introduced(d).map((f) => [f.evidence.find((e) => e.side === 'after')?.line, f.params['key']] as const)
            .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
        expect(byLine).toEqual([[4, 'placeholder:Search projects'], [5, 'label:Project name'], [6, 'jsx-text:Save changes']]);
        expect(introduced(d).every((f) => f.severity === 'warn' && f.dimension === 'ilities.interaction-capability')).toBe(true);
    });

    it('regression: a translated node, code-like text and a single lowercase token are not flagged', async () => {
        const src = "export function A() { return <div className=\"flex\"><b>{t('save')}</b><i>flex</i></div>; }\n";
        expect(introduced(await run({ [F]: 'export {};\n' }, { [F]: src }))).toEqual([]);
    });

    it('regression: i18n catalogs, tests, non-JSX files and paths outside the UI globs are excluded', async () => {
        const files = ['frontend/src/i18n/Hint.tsx', 'frontend/src/components/Save.test.tsx', 'frontend/src/lib/copy.ts'];
        const before = Object.fromEntries(files.map((f) => [f, 'export {};\n']));
        const after = Object.fromEntries(files.map((f) => [f, HARD]));
        expect(introduced(await run(before, after))).toEqual([]);
        expect(introduced(await run({ [F]: '' }, { [F]: HARD }, { ui: { exclude: ['frontend/**'] } }))).toEqual([]);
    });

    it('regression: ratchet — a string already on the before side is not introduced when another line changes', async () => {
        const d = await run({ [F]: HARD }, { [F]: `${HARD}\nexport const x = 1;\n` });
        expect(introduced(d)).toEqual([]);
    });

    it('regression: ui overrides add a text attribute and drop an invalid one', async () => {
        const src = 'export function A() { return <Tip hint="Click to open" />; }\n';
        expect(introduced(await run({ [F]: '' }, { [F]: src }))).toEqual([]);
        expect(introduced(await run({ [F]: '' }, { [F]: src }, { ui: { textAttributes: ['hint'] } })).map((f) => f.params['key'])).toEqual(['hint:Click to open']);
        expect(withOverrides(DEFAULT_REGISTRIES, { ui: { textAttributes: ['no spaces'] } }).dropped).toEqual(['invalid:ui.textAttributes']);
    });
});
