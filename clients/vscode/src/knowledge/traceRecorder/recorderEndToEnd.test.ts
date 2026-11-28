/**
 * End to end: the REAL preload, built by `esbuild.mjs --trace-recorder`, records a REAL node process running a
 * fixture project's `node:test` suite through tsx, with no change to the fixture. This is the proof the recorder
 * works in a user's process; the unit tests only pin its parts.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as module_ from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '../../..');
const MATH = [
    'interface Pair {', // 1
    '  a: number;',
    '  b: number;',
    '}',
    '',
    'export function double(n: number): number {', // 6
    '  return n * 2;',
    '}',
    '',
    'type Unused = string;',
    '',
    'export function quad(n: number): number {', // 12
    '  return double(double(n)) + dep();',
    '}',
    '',
    'export const add = (p: Pair) => p.a + p.b;', // 16
    '',
    "import { dep } from 'dep';",
].join('\n');
const MATH_TEST = [
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { add, quad } from '../src/math.ts';",
    'function helper() { return 1; }',
    "test('math', () => { assert.equal(quad(3), 12 + helper() - 1); assert.equal(add({ a: 1, b: 2 }), 3); });",
].join('\n');

let work: string;
let bundle: string;
let tsxLoader: string;

function makeFixture(name: string, type: 'module' | 'commonjs'): string {
    const dir = path.join(work, name);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'node_modules', 'dep'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: name, private: true, type }));
    fs.writeFileSync(path.join(dir, 'src', 'math.ts'), MATH);
    fs.writeFileSync(path.join(dir, 'test', 'math.test.ts'), MATH_TEST);
    fs.writeFileSync(path.join(dir, 'node_modules', 'dep', 'package.json'), JSON.stringify({ name: 'dep', main: 'index.js' }));
    fs.writeFileSync(path.join(dir, 'node_modules', 'dep', 'index.js'), 'exports.dep = function dep() { return 0; };\n');
    return dir;
}

interface Step { run: string; at: string; file: string; fn: string; line: number; args?: Record<string, string>; ret?: string }

function runFixture(dir: string, importOrder: 'preload-inner' | 'preload-outer'): { status: number | null; output: string; steps: Step[]; files: string[] } {
    const traces = path.join(dir, '.builderforce', 'traces');
    fs.rmSync(traces, { recursive: true, force: true });
    const preload = pathToFileURL(path.join(bundle, 'traceRecorderPreload.mjs')).href;
    const env = { ...process.env, BUILDERFORCE_TRACE_ROOT: dir, BUILDERFORCE_TRACE_DIR: traces, BUILDERFORCE_TRACE_RUN: 'e2e' };
    delete (env as Record<string, unknown>).VITEST;
    // inner: the recorder is registered FIRST (NODE_OPTIONS), so it sees raw TypeScript; outer: registered after tsx, so it sees tsx's JavaScript + inline source map.
    const args = importOrder === 'preload-inner'
        ? ['--import', tsxLoader, '--test', 'test/math.test.ts']
        : ['--import', tsxLoader, '--import', preload, '--test', 'test/math.test.ts'];
    const run = spawnSync(process.execPath, args, {
        cwd: dir,
        env: importOrder === 'preload-inner' ? { ...env, NODE_OPTIONS: `--import=${preload}` } : env,
        encoding: 'utf8',
        timeout: 90_000,
    });
    const files = fs.existsSync(traces) ? fs.readdirSync(traces).filter((f) => f.endsWith('.jsonl')) : [];
    const steps = files.flatMap((f) => fs.readFileSync(path.join(traces, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Step));
    return { status: run.status, output: `${run.stdout}\n${run.stderr}`, steps, files };
}

beforeAll(() => {
    work = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-trace-e2e-'));
    bundle = path.join(work, 'bundle');
    const build = spawnSync(process.execPath, ['esbuild.mjs', '--trace-recorder', bundle], { cwd: pkgRoot, encoding: 'utf8', timeout: 120_000 });
    if (build.status !== 0) throw new Error(`trace recorder build failed:\n${build.stdout}\n${build.stderr}`);
    tsxLoader = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
}, 150_000);

afterAll(() => { fs.rmSync(work, { recursive: true, force: true }); });

const EXPECTED = [
    { fn: 'quad', line: 12, args: { n: '3' }, ret: '12' },
    { fn: 'double', line: 6, args: { n: '3' }, ret: '6' },
    { fn: 'double', line: 6, args: { n: '6' }, ret: '12' },
    { fn: 'add', line: 16, args: { p: '{a, b}' }, ret: '3' },
];

describe('trace recorder, end to end through tsx', () => {
    it('this Node has module.registerHooks, the in-thread hook path', () => {
        expect(typeof (module_ as unknown as { registerHooks?: unknown }).registerHooks).toBe('function');
    });

    for (const [label, type, order] of [
        ['an ESM project, recorder inner to tsx (raw TypeScript)', 'module', 'preload-inner'],
        ['a CommonJS project, recorder inner to tsx (raw TypeScript)', 'commonjs', 'preload-inner'],
        ['an ESM project, recorder outer to tsx (JavaScript + inline source map)', 'module', 'preload-outer'],
        ['a CommonJS project, recorder outer to tsx (JavaScript + inline source map)', 'commonjs', 'preload-outer'],
    ] as const) {
        it(`records ${label}`, () => {
            const dir = makeFixture(`${type}-${order}`, type);
            const { status, output, steps, files } = runFixture(dir, order);
            expect(status, output).toBe(0);
            expect(files).toHaveLength(1);
            expect(files[0]).toMatch(/^e2e-\d+\.jsonl$/);
            // Only the project's own source: no node_modules dep, no test file, no helper.
            expect(new Set(steps.map((s) => s.file))).toEqual(new Set(['src/math.ts']));
            expect(steps.map(({ fn, line, args, ret }) => ({ fn, line, args, ret }))).toEqual(EXPECTED);
            expect(new Set(steps.map((s) => s.run)).size).toBe(1);
            expect(steps[0]!.run).toBe(files[0]!.replace(/\.jsonl$/, ''));
            expect(Number.isNaN(Date.parse(steps[0]!.at))).toBe(false);
        }, 120_000);
    }

    it('records nothing, and changes nothing, without the env', () => {
        const dir = makeFixture('no-env', 'module');
        const run = spawnSync(process.execPath, ['--import', tsxLoader, '--test', 'test/math.test.ts'], {
            cwd: dir,
            env: { ...process.env, NODE_OPTIONS: `--import=${pathToFileURL(path.join(bundle, 'traceRecorderPreload.mjs')).href}`, BUILDERFORCE_TRACE_ROOT: '', BUILDERFORCE_TRACE_DIR: '' },
            encoding: 'utf8',
            timeout: 90_000,
        });
        expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
        expect(fs.existsSync(path.join(dir, '.builderforce'))).toBe(false);
    }, 120_000);
});
