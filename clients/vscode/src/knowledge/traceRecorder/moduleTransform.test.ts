import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { transformLoadResult } from './moduleTransform.js';

const root = path.resolve('/bf-trace-root');
const scope = { roots: [root.replace(/\\/g, '/')] };
const url = pathToFileURL(path.join(root, 'src', 'a.js')).href;
const source = 'export function add(a, b) { return a + b; }\n';

describe('transformLoadResult', () => {
    it('instruments a module', () => {
        const out = transformLoadResult(url, { format: 'module', source }, scope);
        expect(String(out.source)).not.toBe(source);
    });

    it('leaves CommonJS to the `_compile` patch when the async hooks path asks (skipCommonjs)', () => {
        for (const format of ['commonjs', 'commonjs-typescript']) {
            const result = { format, source };
            expect(transformLoadResult(url, result, scope, { skipCommonjs: true })).toBe(result);
        }
        const esm = transformLoadResult(url, { format: 'module', source }, scope, { skipCommonjs: true });
        expect(String(esm.source)).not.toBe(source);
    });

    it('still instruments CommonJS on the in-thread path', () => {
        const out = transformLoadResult(url, { format: 'commonjs', source: 'function f(a) { return a; }\n' }, scope);
        expect(String(out.source)).not.toBe('function f(a) { return a; }\n');
    });
});
