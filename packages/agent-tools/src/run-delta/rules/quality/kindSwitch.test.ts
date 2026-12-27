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
    d.dimensions.flatMap((x) => x.findings).filter((f) => f.ruleId === 'kind-switch' && f.lineage === 'introduced');

const F = 'src/render.ts';
const SWITCH = [
    'export function render(node: Node) {',
    '  switch (node.kind) {',
    "    case 'text': return 1;",
    "    case 'image': return 2;",
    "    case 'video': return 3;",
    '  }',
    '}',
].join('\n');
const CHAIN = [
    'export function label(p: P) {',
    "  if (p.provider === 'openai') return 'a';",
    "  else if (p.provider === 'anthropic') { return 'b'; }",
    "  else if ('google' == p.provider) return 'c';",
    "  return 'd';",
    '}',
].join('\n');

describe('kind-switch', () => {
    it('regression: flags an added switch on a kind member with three string-literal cases', async () => {
        const d = await run({ [F]: 'export {};\n' }, { [F]: SWITCH });
        expect(introduced(d).map((f) => [f.params['member'], f.params['branches'], f.severity])).toEqual([['node.kind', 3, 'warn']]);
        expect(introduced(d)[0]!.dimension).toBe('ilities.maintainability');
    });

    it('regression: flags an if / else-if chain of three comparisons of the same member against string literals', async () => {
        const d = await run({ [F]: 'export {};\n' }, { [F]: CHAIN });
        expect(introduced(d).map((f) => [f.params['member'], f.params['branches']])).toEqual([['p.provider', 3]]);
    });

    it('regression: misses two cases, a non-discriminant member, number cases and a chain over two members', async () => {
        const src = [
            "export function a(n: N) { switch (n.kind) { case 'x': return 1; case 'y': return 2; } }",
            "export function b(n: N) { switch (n.name) { case 'x': return 1; case 'y': return 2; case 'z': return 3; } }",
            'export function c(n: N) { switch (n.kind) { case 1: return 1; case 2: return 2; case 3: return 3; } }',
            "export function d(a: N, b: N) { if (a.kind === 'x') return 1; else if (b.kind === 'y') return 2; else if (a.kind === 'z') return 3; }",
        ].join('\n');
        const d = await run({ [F]: 'export {};\n' }, { [F]: src });
        expect(introduced(d)).toEqual([]);
    });

    it('regression: a test file is excluded, and the member list and threshold come from delta.json', async () => {
        expect(introduced(await run({ 'src/render.test.ts': '' }, { 'src/render.test.ts': SWITCH }))).toEqual([]);
        const narrowed = SWITCH.replace(/node\.kind/, 'node.shape');
        expect(introduced(await run({ [F]: 'export {};\n' }, { [F]: narrowed }))).toEqual([]);
        expect(introduced(await run({ [F]: 'export {};\n' }, { [F]: narrowed }, { kindSwitch: { members: ['shape'] } }))).toHaveLength(1);
        expect(introduced(await run({ [F]: 'export {};\n' }, { [F]: SWITCH }, { kindSwitch: { minBranches: 4 } }))).toEqual([]);
    });

    it('regression: ratchet — a switch already on the before side is not introduced when a case body changes', async () => {
        const d = await run({ [F]: SWITCH }, { [F]: SWITCH.replace('return 1', 'return 10') });
        expect(introduced(d)).toEqual([]);
    });

    it('regression: kindSwitch overrides drop a non-identifier member and a count below two', () => {
        const { registries, dropped } = withOverrides(DEFAULT_REGISTRIES, { kindSwitch: { members: ['not an ident'], minBranches: 1 } });
        expect(registries.kindSwitch).toEqual(DEFAULT_REGISTRIES.kindSwitch);
        expect(dropped).toEqual(['invalid:kindSwitch.members', 'invalid:kindSwitch.minBranches']);
    });

    it('regression: only the switch\'s own cases count; a nested switch\'s cases are not its branches', async () => {
        const src = [
            'export function f(node: Node) {',
            '  switch (node.kind) {',
            "    case 'a': {",
            '      switch (node.mode) {',
            "        case 'x': return 1;",
            "        case 'y': return 2;",
            "        case 'z': return 3;",
            '      }',
            '      return 0;',
            '    }',
            "    case 'b': return 4;",
            '  }',
            '}',
        ].join('\n');
        const d = await run({ [F]: 'export {};\n' }, { [F]: src });
        expect(introduced(d).map((f) => [f.params['key'], f.params['branches']])).toEqual([['switch:mode', 3]]);
    });

    it('regression: a condition with a long run of whitespace is read in linear time', async () => {
        const src = `export function f(x: X) {\n  if (x.kind${' '.repeat(32_000)}=== 'a') return 1;\n  else if (x.kind === 'b') return 2;\n  else if (x.kind === 'c') return 3;\n  return 0;\n}\n`;
        const t0 = performance.now();
        const d = await run({ [F]: 'export {};\n' }, { [F]: src });
        expect(performance.now() - t0).toBeLessThan(1500);
        expect(introduced(d).map((f) => f.params['key'])).toEqual(['if-chain:kind']);
    });
});
