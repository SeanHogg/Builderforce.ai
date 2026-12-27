import { expect, it } from 'vitest';
import { complexityReport, complexitySource, cyclomaticComplexity } from './codeComplexity.js';

it('regression: identifies the body after a nested TypeScript object return type', () => {
    for (const type of ['{ value: { n: number } }', 'Promise<{ value: { n: number } }>']) {
        const text = `function run(x: number): ${type}\n{\n if (x && x > 1) throw Error();\n return {value:{n:x}};\n}`;
        expect(complexityReport('typed.ts', text)).toEqual({ max: 3, total: 3, functions: 1, line: 2 });
    }
});

it('regression: ignores regex decisions and braces without swallowing division or real decisions', () => {
    const text = [
        'function first() { const re = /if|while|[{}]?|\\{/; return re; }',
        'function second(x) { return x / 2 ? x : 0; }',
    ].join('\r\n');
    const source = complexitySource(text, 'js');
    expect(source.structural.length).toBe(text.length);
    expect(source.bare).toContain('/if');
    expect(complexityReport('a.js', text)).toEqual({ total: 3, max: 2, functions: 2, line: 2 });
    expect(cyclomaticComplexity('a.js', text, source.structural)).toEqual(cyclomaticComplexity('a.js', text));
});

it('reports nested and sibling bodies independently, with module decisions only in the total', () => {
    const src = 'if (enabled) {}\nfunction f() {\n const g = () => { if (a && b) {} };\n if (x) {} }\nfunction last() {}';
    expect(complexityReport('file.ts', src)).toEqual({ total: 7, max: 3, functions: 3, line: 3 });
    expect(complexityReport('file.md', 'if (a) {}').line).toBeNull();
});

it('keeps nested Python decisions separate across empty lines and dedents', () => {
    const src = 'def a():\n    def b():\n        if x and y:\n            pass\n\n    if z: pass\ndef c(): pass\nif m: pass';
    expect(complexityReport('file.py', src)).toEqual({ total: 7, max: 3, functions: 3, line: 2 });
});

it('regression: large function counts do not exhaust the argument stack', () => {
    const text = 'function f() { if (x) {} }\n'.repeat(140_000);
    expect(cyclomaticComplexity('large.ts', text, text)).toEqual({ total: 280_000, max: 2, functions: 140_000 });
}, 30_000);
