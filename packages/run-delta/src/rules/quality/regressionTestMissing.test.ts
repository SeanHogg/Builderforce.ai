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
const fresh = (d: RunDelta, ruleId: string) => d.dimensions.flatMap((x) => x.findings)
    .filter((f) => f.ruleId === ruleId && f.lineage === 'introduced').map((f) => f.params['file']);
const missing = (d: RunDelta) => fresh(d, 'regression-test-missing');

const IMPL = 'src/price.ts';
const OLD = "import { round } from './round';\nexport function price(n: number) { return round(n * 1.1); }\n";
const NEW = "import { round } from './round';\nexport function price(n: number) { return round(n * 1.2); }\n";
const test = (...titles: string[]) =>
    `import { price } from './price';\ndescribe('price', () => {\n${titles.map((t) => `  it('${t}', () => { expect(price(1)).toBe(1); });`).join('\n')}\n});\n`;

describe('regression-test-missing', () => {
    it('regression: a behaviour change whose tests changed without an added regression test is reported once per file', async () => {
        const taxTest = (n: number) => `import { tax } from './tax';\nit('taxes', () => { expect(tax).toBe(${n}); });\n`;
        const d = await run(
            { [IMPL]: OLD, 'src/price.test.ts': test('prices'), 'src/tax.ts': 'export const tax = 1;\n', 'src/tax.test.ts': taxTest(1) },
            { [IMPL]: NEW, 'src/price.test.ts': test('prices', 'marks up 20%'), 'src/tax.ts': 'export const tax = 2;\n', 'src/tax.test.ts': taxTest(2) },
        );
        expect(missing(d)).toEqual(['src/price.ts', 'src/tax.ts']);
        const f = d.dimensions.flatMap((x) => x.findings).find((x) => x.ruleId === 'regression-test-missing')!;
        expect([f.severity, f.dimension]).toEqual(['warn', 'ilities.maintainability']);
    });

    it('regression: a file no changed test touches is untested-change\'s finding, not reported twice', async () => {
        const d = await run({ [IMPL]: OLD }, { [IMPL]: NEW });
        expect(missing(d)).toEqual([]);
        expect(fresh(d, 'untested-change')).toEqual(['src/price.ts']);
    });

    it('regression: a paired test that gains a `regression:` test covers the file, by import or by companion name', async () => {
        const byImport = await run({ [IMPL]: OLD, 'test/p.test.ts': test('prices') }, { [IMPL]: NEW, 'test/p.test.ts': test('prices', 'regression: 20% markup').replace("'./price'", "'../src/price'") });
        expect(missing(byImport)).toEqual([]);
        const byName = await run({ [IMPL]: OLD, 'src/price.test.ts': '' }, { [IMPL]: NEW, 'src/price.test.ts': "it('regression: 20% markup', () => { expect(1).toBe(1); });\n" });
        expect(missing(byName)).toEqual([]);
    });

    it('regression: a test without the prefix, or a regression test already present before, does not cover it; an unpaired one leaves it untested', async () => {
        const plain = await run({ [IMPL]: OLD, 'src/price.test.ts': test('prices') }, { [IMPL]: NEW, 'src/price.test.ts': test('prices', 'marks up 20%') });
        expect(missing(plain)).toEqual(['src/price.ts']);
        const existing = await run({ [IMPL]: OLD, 'src/price.test.ts': test('regression: old') }, { [IMPL]: NEW, 'src/price.test.ts': `${test('regression: old')}// touched\n` });
        expect(missing(existing)).toEqual(['src/price.ts']);
        const unpaired = await run({ [IMPL]: OLD, 'src/other.test.ts': '' }, { [IMPL]: NEW, 'src/other.test.ts': "it('regression: x', () => { expect(1).toBe(1); });\n" });
        expect([missing(unpaired), fresh(unpaired, 'untested-change')]).toEqual([[], ['src/price.ts']]);
    });

    it('regression: ratchet — comment, whitespace and import-only edits are not behaviour changes', async () => {
        const reformatted = "import { round } from './round';\nimport { log } from './log';\n// pricing\nexport function price(n: number) {\n  return round(n * 1.1);\n}\n";
        expect(missing(await run({ [IMPL]: OLD }, { [IMPL]: reformatted }))).toEqual([]);
        expect(missing(await run({ 'src/types.ts': 'export type T = 1;\n' }, { 'src/types.ts': 'export type T = 2;\n' }))).toEqual([]);
    });

    it('regression: a test under a `describe(\'regression: …\')` counts as a regression test', async () => {
        const nested = "import { price } from './price';\ndescribe('regression: 20% markup', () => {\n  it('marks up', () => { expect(price(1)).toBe(1.2); });\n});\n";
        expect(missing(await run({ [IMPL]: OLD, 'src/price.test.ts': test('prices') }, { [IMPL]: NEW, 'src/price.test.ts': nested }))).toEqual([]);
    });

    it('regression: the prefix comes from delta.json; an invalid one is dropped', async () => {
        const after = { [IMPL]: NEW, 'src/price.test.ts': "it('bug #12: markup', () => { expect(1).toBe(1); });\n" };
        expect(missing(await run({ [IMPL]: OLD, 'src/price.test.ts': '' }, after, { regressionPrefix: 'bug #' }))).toEqual([]);
        expect(withOverrides(DEFAULT_REGISTRIES, { regressionPrefix: '' }).dropped).toEqual(['invalid:regressionPrefix']);
    });
});
