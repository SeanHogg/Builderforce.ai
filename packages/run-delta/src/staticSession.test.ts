import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRIES } from './registry/defaults.js';
import { withOverrides } from './registry/overrides.js';
import { fileFindings, staticSessionDelta } from './staticSession.js';

const path = 'src/example.ts';

function findings(after: string, rule: string, before: string | null = null) {
    return fileFindings({ path, before, after }, [rule]);
}

describe('static session', () => {
    it('reports fresh findings and skips identical content', async () => {
        const older = 'try { first(); } catch {}';
        const fresh = 'try { second(); } catch (error) { console.warn(error); }';
        const report = await staticSessionDelta([path, 'src/unchanged.ts'], {
            before: async () => older,
            after: async (name) => name === path ? older + '\n' + fresh : older,
        });
        expect(report.changedFiles).toEqual([path]);
        expect(report.findings.filter((row) => row.ruleId === 'catch-swallowed')).toMatchObject([
            { line: 2, params: { key: 'catch-log-only' } },
        ]);
    });

    it('recognizes multiple multiline log calls, but accepts recovery and a reasoned waiver', async () => {
        const source = 'try { work(); } catch (error) {\n console.error(\n  error\n );\n logger.warn(error)\n}';
        expect(await findings(source, 'catch-swallowed')).toHaveLength(1);
        expect(await findings(source.replace('logger.warn(error)', '// error-logging: optional check'), 'catch-swallowed')).toEqual([]);
        expect(await findings(source.replace('logger.warn(error)', 'throw error'), 'catch-swallowed')).toEqual([]);
        expect(await findings('work().catch(noop)', 'catch-swallowed')).toHaveLength(1);
    });

    it('detects consecutive code comments and ignores isolated or documentation comments', async () => {
        expect(await findings('// const item = 1;\n// return item;', 'commented-out-code')).toHaveLength(1);
        expect(await findings('/*\n// const item = 1;\n// return item;\n*/', 'commented-out-code')).toEqual([]);
        expect(await findings('/**\n * const item = 1;\n * return item;\n */\n// const one = 1;', 'commented-out-code')).toEqual([]);
    });

    it('counts destructuring, nested defaults and generic types as single parameters', async () => {
        const source = [
            'function short({ x, y }, pair: Map<X, Y>, make = build(a, b), four) {}',
            'const fn = ({ x, y }, pair: Map<X, Y>, make = build(a, b), four, five) => five;',
            'class Example { do(a, b, c, d, e): void {} }',
            'invoke(a, b, c, d, e);',
        ].join('\n');
        expect((await findings(source, 'long-parameter-list')).map((row) => row.line)).toEqual([2, 3]);

        const { registries } = withOverrides(DEFAULT_REGISTRIES, { maxParams: 5 });
        const report = await staticSessionDelta([path], { before: async () => null, after: async () => source }, undefined, { registries });
        expect(report.findings.some((row) => row.ruleId === 'long-parameter-list')).toBe(false);
    });

    it('excludes test files', async () => {
        const after = 'try { work(); } catch {}\n// const x = 1;\n// return x;\nconst fn = (a, b, c, d, e) => e;';
        const rules = ['catch-swallowed', 'commented-out-code', 'long-parameter-list'];
        expect(await fileFindings({ path: 'src/example.test.ts', before: null, after }, rules)).toEqual([]);
    });
});
