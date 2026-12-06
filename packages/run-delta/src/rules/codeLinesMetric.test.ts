import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../contract.js';
import { computeRunDelta } from '../engine/computeRunDelta.js';
import { defaultDimensionRegistry } from '../registry/dimensions.js';
import { fixture, type Files } from '../testing/fixturePorts.js';

async function run(before: Files, after: Files): Promise<RunDelta> {
    const { input, ports } = fixture(before, after);
    return computeRunDelta(input, defaultDimensionRegistry(), ports);
}
const metric = (d: RunDelta, id: string) => d.dimensions.flatMap((x) => x.metrics).find((m) => m.metricId === id)!;
const big = (n: number) => Array.from({ length: n }, (_, i) => `export const v${i} = ${i};`).join('\n') + '\n';

describe('code.lines / code.godFiles metrics', () => {
    it('counts production code lines before and after, ignoring blanks and tests', async () => {
        const d = await run(
            { 'src/a.ts': 'export const a = 1;\n' },
            { 'src/a.ts': 'export const a = 1;\n\nexport const b = 2;\nexport const c = 3;\n', 'src/a.test.ts': 'it(1);\nit(2);\n' },
        );
        expect(metric(d, 'code.lines')).toMatchObject({ before: 1, after: 3, unit: 'lines' });
    });

    it('regression: a comment-only edit changes code.lines by 0', async () => {
        const d = await run(
            { 'src/a.ts': 'export const a = 1;\n' },
            { 'src/a.ts': '// why this\n/* more\n   words */\nexport const a = 1;\n' },
        );
        const m = metric(d, 'code.lines');
        expect(m.after! - m.before!).toBe(0);
    });

    it('code.godFiles counts changed production files over 400 physical lines', async () => {
        const d = await run({ 'src/a.ts': big(10) }, { 'src/a.ts': big(401), 'src/b.ts': big(5) });
        expect(metric(d, 'code.godFiles')).toMatchObject({ before: 0, after: 1 });
    });
});
