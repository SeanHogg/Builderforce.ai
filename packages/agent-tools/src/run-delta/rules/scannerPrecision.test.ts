import { expect, it } from 'vitest';
import { computeRunDelta } from '../engine/computeRunDelta.js';
import { defaultDimensionRegistry } from '../registry/dimensions.js';
import { fixture } from '../testing/fixturePorts.js';

async function findings(source: string, rule: string) {
    const { input, ports } = fixture({}, { 'src/sample.ts': source });
    const delta = await computeRunDelta(input, defaultDimensionRegistry(), ports);
    return delta.dimensions.flatMap(d => d.findings.filter(f => f.ruleId === rule).map(f => f.evidence[0]?.line));
}

it('distinguishes held promises from unhandled chains', async () => {
    expect(await findings([
        'pending ??= lookup().then(save);',
        'obj.pending ||= lookup().then(save);',
        'pending &&= lookup().then(save);',
        'lookup().then(save);',
    ].join('\n'), 'floating-promise')).toEqual([4]);
});

it('reports nesting within assertions and consuming groups only', async () => {
    expect((await findings(String.raw`const a = /(?:[^\n]|\n(?![ \t]*\n))+/;
const b = /(?=(a+)+)/;
const c = /(?:x(?!y)z+)+/;`, 'regex-redos')).sort()).toEqual([2, 3]);
});
