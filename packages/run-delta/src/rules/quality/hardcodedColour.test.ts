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
    d.dimensions.flatMap((x) => x.findings).filter((f) => f.ruleId === 'hardcoded-colour' && f.lineage === 'introduced');

const TSX = 'frontend/src/components/Chip.tsx';
const CSS = 'frontend/src/components/chip.module.css';

describe('hardcoded-colour', () => {
    it('regression: flags a hex in a style object and an rgba() in a colour slot', async () => {
        const src = "export const Chip = () => <span style={{ color: '#0A0F1A', background: 'rgba(34,197,94,0.12)' }} />;\n";
        const d = await run({ [TSX]: 'export {};\n' }, { [TSX]: src });
        expect(introduced(d).map((f) => f.params['literal'])).toEqual(['#0a0f1a', 'rgba']);
        expect(introduced(d).every((f) => f.severity === 'warn' && f.dimension === 'ilities.interaction-capability')).toBe(true);
    });

    it('regression: flags a hex in a stylesheet, but not one inside a var() fallback, a gradient, a comment or a character reference', async () => {
        const css = [
            '.a { color: #fff; }',
            '.b { color: var(--text, #123456); }',
            '.c { background: linear-gradient(0deg, rgba(0,0,0,.5), transparent); }',
            '/* #abcdef is the old brand */',
        ].join('\n');
        const d = await run({ [CSS]: '' }, { [CSS]: css });
        expect(introduced(d).map((f) => f.params['literal'])).toEqual(['#fff']);
        const ref = "export const PIPE = '#124;';\nexport const C = () => <i style={{ color: 'var(--text)' }} />;\n";
        expect(introduced(await run({ [TSX]: '' }, { [TSX]: ref }))).toEqual([]);
    });

    it('regression: tests, declarations and non-UI files are excluded; ui.exclude adds more', async () => {
        const src = "export const RED = '#ff0000';\n";
        const files = ['frontend/src/components/Chip.test.tsx', 'frontend/src/types.d.ts', 'api/src/colours.ts'];
        const before = Object.fromEntries(files.map((f) => [f, '']));
        const after = Object.fromEntries(files.map((f) => [f, src]));
        expect(introduced(await run(before, after))).toEqual([]);
        expect(introduced(await run({ [TSX]: '' }, { [TSX]: src }, { ui: { exclude: ['Chip.tsx'] } }))).toEqual([]);
    });

    it('regression: ratchet — a colour already on the before side is not introduced', async () => {
        const src = "export const Chip = () => <span style={{ color: '#0a0f1a' }} />;\n";
        const d = await run({ [TSX]: src }, { [TSX]: `${src}export const x = 1;\n` });
        expect(introduced(d)).toEqual([]);
    });
});

/** Every introduced or resolved finding of the rule, as `lineage literal`. */
const moved = (d: RunDelta) => d.dimensions.flatMap((x) => x.findings)
    .filter((f) => f.ruleId === 'hardcoded-colour' && (f.lineage === 'introduced' || f.lineage === 'resolved'))
    .map((f) => `${f.lineage} ${String(f.params['literal'])}`);

describe('hardcoded-colour: token declarations, exemptions and anchors', () => {
    it('regression: declaring a theme token in globals.css (an exempt file) is not a literal', async () => {
        const path = 'frontend/src/app/globals.css';
        const before = ':root {\n  --a: #111111;\n}\n';
        expect(introduced(await run({ [path]: before }, { [path]: ':root {\n  --a: #111111;\n  --b: #222222;\n}\n' }))).toEqual([]);
    });

    it('regression: a `--name: <colour>` declaration defines a token in any stylesheet; using a literal still counts', async () => {
        const css = ':root {\n  --b: #222222;\n  --wash: rgba(0, 0, 0, 0.4);\n}\n.a { color: #333333; }\n';
        expect(introduced(await run({ [CSS]: '' }, { [CSS]: css })).map((f) => f.params['literal'])).toEqual(['#333333']);
    });

    it('regression: the exemption list is COLOUR_EXEMPT by default and a repo may add to it', async () => {
        const doc = 'frontend/src/lib/printDocument.ts';
        expect(introduced(await run({ [doc]: '' }, { [doc]: "export const ink = '#000000';\n" }))).toEqual([]);
        const legacy = 'frontend/src/components/legacy/Old.tsx';
        const src = "export const Old = () => <i style={{ color: '#123456' }} />;\n";
        expect(introduced(await run({ [legacy]: '' }, { [legacy]: src })).length).toBe(1);
        expect(introduced(await run({ [legacy]: '' }, { [legacy]: src }, { ui: { colourExempt: ['^frontend/src/components/legacy/'] } }))).toEqual([]);
    });

    it('regression: a built-in exemption names the frontend file, not the same name under another package\'s or tenant\'s src/', async () => {
        const src = "export const ink = '#000000';\n";
        expect(introduced(await run({ 'frontend/src/components/builder/QrCode.tsx': '' }, { 'frontend/src/components/builder/QrCode.tsx': src }))).toEqual([]);
        for (const path of ['tenant-a/src/components/builder/QrCode.tsx', 'packages/kit/src/components/builder/QrCode.tsx']) {
            expect(introduced(await run({ [path]: '' }, { [path]: src })).length, path).toBe(1);
        }
    });

    it('regression: an `#id` selector is not a hex colour', async () => {
        const css = '#add-button { color: var(--accent); }\n#abc, #def:hover {\n  border-color: var(--border);\n}\n';
        expect(introduced(await run({ [CSS]: '' }, { [CSS]: css }))).toEqual([]);
    });

    it('regression: a character reference added before an unchanged colour moves no finding (blanking keeps offsets)', async () => {
        const before = "export const s = '#0a0f1a';\n";
        const after = "export const p = '#124;'; export const s = '#0a0f1a';\n";
        expect(moved(await run({ [TSX]: before }, { [TSX]: after }))).toEqual([]);
    });

    it('regression: a functional colour is anchored on its call, so editing the rest of the slot moves nothing', async () => {
        const at = (pad: number) => `export const C = () => <b style={{ color: 'rgb(1,2,3)', padding: ${pad} }} />;\n`;
        expect(moved(await run({ [TSX]: at(4) }, { [TSX]: at(8) }))).toEqual([]);
    });
});
