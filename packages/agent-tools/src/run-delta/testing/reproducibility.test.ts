import { writeFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { computeRunDelta } from '../engine/computeRunDelta.js';
import { predictRulePrecision, type RuleVote } from '../predict/rulePrecision.js';
import { defaultDimensionRegistry } from '../registry/dimensions.js';
import { fixture } from './fixturePorts.js';

it('emits reproducible static delta and prediction results for the cross-platform gate', async () => {
    const before = 'export function total(a: string): number {\n  return 1;\n}\n';
    const after = 'export function total(a: number): number {\n  return a;\n}\n';
    const compute = (eol: string) => {
        const { input, ports } = fixture(
            { 'src/total.ts': before.replaceAll('\n', eol) },
            { 'src/total.ts': after.replaceAll('\n', eol) },
        );
        return computeRunDelta(input, defaultDimensionRegistry(), ports);
    };
    const delta = await compute(process.platform === 'win32' ? '\r\n' : '\n');
    expect(delta.digest).toBe((await compute('\n')).digest);
    expect(delta.dimensions.flatMap((dimension) => dimension.findings).some((finding) => finding.ruleId === 'api-breaking')).toBe(true);

    const votes: RuleVote[] = Array.from({ length: 200 }, (_, i) => ({
        lineageId: `lineage-${i}`,
        voterId: 'test-reviewer',
        tp: i < 60,
    }));
    const { decision, prediction } = predictRulePrecision({ votes });
    expect(decision).toBe('demote');
    expect(prediction.status).toBe('ok');

    if (process.env.RUN_DELTA_ORACLE_OUTPUT) {
        await writeFile(process.env.RUN_DELTA_ORACLE_OUTPUT, JSON.stringify({ digest: delta.digest, prediction }) + '\n');
    }
});
