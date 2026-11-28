import { describe, expect, it } from 'vitest';
import { parse } from '@babel/parser';
import { instrumentSource } from './instrumentSource.js';

const TS = [
    '#!/usr/bin/env node',
    '"use strict";',
    'import { x } from "./x";',
    'export function plain(a: number, b = 2, ...rest: number[]): number {',
    '  return a + b;',
    '}',
    'function overload(a: string): string;',
    'function overload(a: number): number;',
    'function overload(a: any): any {',
    '  return a;',
    '}',
    'export default function () { return 1; }',
    'export async function later(id: string): Promise<string> {',
    '  return await Promise.resolve(id);',
    '}',
    'const arrowBlock = (p: string) => {',
    '  return p;',
    '};',
    'const arrowExpr = (p: number): number => p + 1;',
    'const arrowObj = (p: number) => ({ p });',
    'const fnExpr = function (q: number) { return q; };',
    'const obj = {',
    '  method(a: number) { return a; },',
    '  prop: (z: number) => z,',
    '  get g() { return 1; },',
    '  set s(v: number) {},',
    '  async am() { return 1; },',
    '  *gen() { yield 1; },',
    '};',
    'class Widget {',
    '  constructor(private n: number) {}',
    '  run(a: number): number { return a; }',
    '  static make(): Widget { return new Widget(1); }',
    '  handler = (e: string) => e;',
    '  get v() { return 1; }',
    '  abstractLike?(): void;',
    '}',
    'const Anon = class { go() { return 1; } };',
    'function destructured({ a, b }: { a: number; b: number }, [c]: number[]) { return a + b + c; }',
    'function withThis(this: Widget, k: number) { return k; }',
    'function* generator() { yield 1; }',
    'declare function ambient(a: number): void;',
    'interface Shape { area(): number }',
    'type Fn = (a: number) => number;',
    '[1, 2].forEach(function () {});',
    '[1, 2].map((v) => v);',
].join('\n');

const parsesAsTs = (code: string): void => {
    expect(() => parse(code, { sourceType: 'unambiguous', plugins: ['typescript', 'decorators-legacy'], allowReturnOutsideFunction: true })).not.toThrow();
};

describe('instrumentSource', () => {
    const result = instrumentSource(TS, { file: 'src/sample.ts' });
    const out = result!.code;

    it('keeps every original line (text is only inserted, never a newline) and still parses', () => {
        expect(result).not.toBeNull();
        expect(out.split('\n').length).toBe(TS.split('\n').length);
        parsesAsTs(out);
    });

    it('keeps the shebang on line 1 and the directive before the binder', () => {
        const lines = out.split('\n');
        expect(lines[0]).toBe('#!/usr/bin/env node');
        expect(lines[1]!.startsWith('"use strict";function __bfT(')).toBe(true);
    });

    it('names each function form and records its start line', () => {
        const calls = [...out.matchAll(/__bfT\("([^"]+)",(\d+),(\[[^\]]*\]),/g)].map((m) => `${m[1]}@${m[2]}`);
        expect(calls).toEqual([
            'plain@4', 'overload@9', 'later@13', 'arrowBlock@16', 'arrowExpr@19', 'arrowObj@20', 'fnExpr@21',
            'method@23', 'prop@24', 'am@27', 'Widget.run@32', 'Widget.make@33', 'Widget.handler@34', 'Anon.go@38',
            'destructured@39', 'withThis@40',
        ]);
    });

    it('skips anonymous functions, generators, accessors, constructors, overload signatures and type-only code', () => {
        const names = [...out.matchAll(/__bfT\("([^"]+)"/g)].map((m) => m[1]);
        for (const skipped of ['generator', 'gen', 'g', 's', 'constructor', 'Widget.constructor', 'ambient', 'area', 'v', 'abstractLike']) {
            expect(names).not.toContain(skipped);
        }
        expect(names.filter((n) => n === 'overload')).toHaveLength(1);
    });

    it('wraps block bodies in a thunk (async stays async), keeping the body in place', () => {
        expect(out).toContain('function plain(a: number, b = 2, ...rest: number[]): number {return __bfT("plain",4,["a","b","rest"],arguments,() => {');
        expect(out).toContain('{return __bfT("later",13,["id"],arguments,async () => {');
        expect(out).toContain('const arrowExpr = (p: number): number => __bfT("arrowExpr",19,["p"],[p],() => (p + 1));');
        expect(out).toContain('=> (__bfT("arrowObj",20,["p"],[p],() => ({ p })));');
        expect(out).toContain('"destructured",39,["arg0","arg1"],arguments');
        expect(out).toContain('"withThis",40,["k"],arguments');
    });

    it('binds the file once per module through a hoisted declaration', () => {
        expect(out).toContain('globalThis.__bfTraceFor?.("src/sample.ts")');
        expect(out.match(/function __bfT\(/g)).toHaveLength(1);
    });

    it('returns null for unparseable source, source without functions and already-instrumented source', () => {
        expect(instrumentSource('const = ;', { file: 'a.ts' })).toBeNull();
        expect(instrumentSource('export const a = 1;', { file: 'a.ts' })).toBeNull();
        expect(instrumentSource(out, { file: 'a.ts' })).toBeNull();
    });

    it('handles JSX and a decorated class in a .tsx file', () => {
        const tsx = 'export const View = (p: { n: number }) => <div>{p.n}</div>;\nfunction* g() {}\n';
        const r = instrumentSource(tsx, { file: 'View.tsx' });
        expect(r!.code).toContain('"View",1');
        const decorated = '@sealed\nclass A {\n  @log\n  run(a: number) { return a; }\n}\n';
        const d = instrumentSource(decorated, { file: 'A.ts' });
        expect(d!.code).toContain('"A.run",4');
    });

    it("names a function through esbuild's __name(), and leaves the transpiler's helpers and constant getters alone", () => {
        const js = [
            'var __name = (target, value) => Object.defineProperty(target, "name", { value, configurable: true });',
            'var add = /* @__PURE__ */ __name((a, b) => a + b, "add");',
            '__export(m, { add: () => add });',
            'var __async = (g) => new Promise((resolve) => { var step = (x) => resolve(x); step(g); });',
        ].join('\n');
        const r = instrumentSource(js, { file: 'm.js' });
        expect([...r!.code.matchAll(/__bfT\("([^"]+)"/g)].map((m) => m[1])).toEqual(['add']);
    });

    it('uses the position map for the line when one is given', () => {
        const r = instrumentSource('function f() { return 1; }\n', { file: 'a.js', mapLine: (line) => line + 40 });
        expect(r!.code).toContain('"f",41');
    });
});

interface Call { file: string; name: string; line: number; params: readonly string[]; args: unknown[]; ret?: unknown }

/** Runs an instrumented JS module body with a fake per-file recorder and returns what it recorded. */
function runInstrumented(code: string, file: string, extra = ''): { calls: Call[]; value: unknown } {
    const calls: Call[] = [];
    const fake = { __bfTraceFor: (f: string) => (name: string, line: number, params: readonly string[], args: ArrayLike<unknown>, thunk: () => unknown) => {
        const call: Call = { file: f, name, line, params, args: Array.from(args) };
        calls.push(call);
        const ret = thunk();
        call.ret = ret;
        return ret;
    } };
    const inst = instrumentSource(code, { file });
    expect(inst).not.toBeNull();
    const fn = new Function('globalThis', `${inst!.code}\n${extra}`);
    return { calls, value: fn(fake) };
}

describe('instrumentSource edge cases', () => {
    it('keeps a semicolon-less module directive and function directive valid', () => {
        const code = "'use strict'\nfunction f(a){ 'use strict'\n return a + 1 }\nfunction g() { \"use strict\"\n return 2 }\nreturn [f(1), g()];";
        const { calls, value } = runInstrumented(code, 'src/d.js');
        expect(value).toEqual([2, 2]);
        expect(calls.map((c) => c.name)).toEqual(['f', 'g']);
        const out = instrumentSource("'use strict'\nfunction f(){}", { file: 'src/d.js' })!.code;
        expect(out.startsWith("'use strict';function __bfT(")).toBe(true);
        expect(() => parse(out, { sourceType: 'script' })).not.toThrow();
    });

    it('leaves a function that redeclares its own parameter (or `arguments`) alone, so it behaves identically', () => {
        const code = [
            'function f(opts) { var opts = opts || {}; return opts.x; }',
            'function g(opts) { if (true) { var opts = 5; } return opts; }',
            'function h(a) { function a() { return 1; } return typeof a; }',
            'function k() { var arguments = 3; return arguments; }',
            'function d({ cfg }) { for (var cfg of [4]) {} return cfg; }',
            'function ok(opts) { var other = 1; function inner() { var opts = 2; return opts; } return [opts, other, inner()]; }',
            'return [f({ x: 1 }), f(), g(9), h(1), k(), d({ cfg: 1 }), ok(7)];',
        ].join('\n');
        const plain = new Function(code)() as unknown[];
        const { calls, value } = runInstrumented(code, 'src/r.js');
        expect(value).toEqual(plain);
        expect(calls.map((c) => c.name)).toEqual(['ok', 'inner']);
    });

    it('does not count a TypeScript `this` parameter as an argument', () => {
        const out = instrumentSource('function f(this: void, { x }: P, y: number) { return y; }', { file: 'src/t.ts' })!.code;
        expect(out).toContain('["arg0","y"]');
    });
});

describe('instrumented JavaScript still behaves the same', () => {
    const SRC = [
        'function add(a, b = 10) { return a + b; }',
        'const mul = (a, b) => a * b;',
        'const neg = (a) => -a;',
        'class C {',
        '  constructor() { this.k = 3; }',
        '  scale(n) { return n * this.k; }',
        '  arrow = (n) => n + this.k;',
        '  who() { return [arguments.length, this.constructor.name]; }',
        '}',
        'const o = { twice(n) { return add(n, n); } };',
        'function Legacy(v) { this.v = v; }',
        'function strict() { "use strict"; return this === undefined; }',
        'async function waits(n) { await null; return n + 1; }',
        'function boom() { throw new Error("no"); }',
    ].join('\n');
    const EXTRA = [
        'const c = new C();',
        'const out = { add: add(1), add2: add(1, 2), mul: mul(3, 4), neg: neg(5), scale: c.scale(2), arrow: c.arrow(1), who: c.who(1, 2),',
        '  twice: o.twice(4), legacy: new Legacy(9).v, strict: strict(), waits: waits(1), c: c instanceof C };',
        'try { boom(); } catch (e) { out.err = e.message; }',
        'return out;',
    ].join('\n');

    it('returns the same values, preserves this / arguments / new, and records name, line and args', async () => {
        const plain = new Function(`${SRC}\n${EXTRA}`)() as Record<string, unknown>;
        const { calls, value } = runInstrumented(SRC, 'src/m.js', EXTRA);
        const traced = value as Record<string, unknown>;
        expect(await traced.waits).toBe(await plain.waits);
        for (const key of Object.keys(plain).filter((k) => k !== 'waits')) expect(traced[key]).toEqual(plain[key]);
        const byName = (n: string): Call => calls.find((c) => c.name === n)!;
        expect(byName('add')).toMatchObject({ file: 'src/m.js', line: 1, params: ['a', 'b'], args: [1] });
        expect(byName('mul')).toMatchObject({ line: 2, params: ['a', 'b'], args: [3, 4] });
        expect(byName('C.scale')).toMatchObject({ line: 6, args: [2], ret: 6 });
        expect(byName('C.arrow')).toMatchObject({ line: 7 });
        expect(byName('C.who').args).toEqual([1, 2]);
        expect(byName('twice')).toMatchObject({ line: 10 });
        expect(calls.some((c) => c.name === 'C.constructor')).toBe(false);
    });
});
