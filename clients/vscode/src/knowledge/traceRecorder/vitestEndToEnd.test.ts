/**
 * End to end: the REAL Vite plugin and worker setup file, built by `esbuild.mjs --trace-recorder`, record a REAL
 * `vitest run` of a fixture project through the generated wrapper config, with no change to the fixture. The
 * fixture lives INSIDE the repo (so `vitest` resolves from its parents) but not under `node_modules` (vitest's
 * default exclude would skip it), and is removed afterwards.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { vitestWrapperConfig } from './vitestWrapper.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '../../..');
const require_ = createRequire(import.meta.url);

const MATH = [
    'export function double(n: number): number {', // 1
    '  return n * 2;',
    '}',
    '',
    'export function quad(n: number): number {', // 5
    '  return double(double(n));',
    '}',
    '',
    'export async function later(password: string, n: number): Promise<number> {', // 9
    '  return n + 1;',
    '}',
].join('\n');
const MATH_TEST = [
    "import { expect, test } from 'vitest';",
    "import { later, quad } from './src/math';",
    "test('math', async () => {",
    '  expect(quad(3)).toBe(12);',
    "  expect(await later('hunter2', 1)).toBe(2);",
    '});',
].join('\n');
const USER_CONFIG = "import { defineConfig } from 'vitest/config';\nexport default defineConfig({ test: { include: ['math.test.ts'] } });\n";

let work: string;
let bundle: string;

interface Step { run: string; file: string; fn: string; line: number; args?: Record<string, string>; ret?: string }

function makeFixture(name: string, withConfig: boolean): string {
    const dir = path.join(work, name);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'math.ts'), MATH);
    fs.writeFileSync(path.join(dir, 'math.test.ts'), MATH_TEST);
    if (withConfig) fs.writeFileSync(path.join(dir, 'vitest.config.ts'), USER_CONFIG);
    return dir;
}

function runVitest(dir: string, withConfig: boolean): { status: number | null; output: string; steps: Step[]; files: string[] } {
    // The host resolves the project's `vitest/config` (the ESM entry) from the package dir.
    const vitestConfigModule = require_.resolve('vitest/config').replace(/config\.cjs$/, 'config.js');
    const wrapper = path.join(dir, 'trace.vitest.config.mjs');
    fs.writeFileSync(wrapper, vitestWrapperConfig({
        userConfig: withConfig ? path.join(dir, 'vitest.config.ts') : null,
        vitestConfigModule,
        pluginModule: path.join(bundle, 'traceRecorderVitest.mjs'),
        setupModule: path.join(bundle, 'traceRecorderSetup.mjs'),
    }));
    const traces = path.join(dir, '.builderforce', 'traces');
    const env: Record<string, string | undefined> = { ...process.env, BUILDERFORCE_TRACE_ROOT: dir, BUILDERFORCE_TRACE_DIR: traces, BUILDERFORCE_TRACE_RUN: 'vt' };
    for (const key of Object.keys(env)) if (key.startsWith('VITEST') || key === 'TEST') delete env[key];
    const vitestBin = path.join(path.dirname(require_.resolve('vitest/package.json')), 'vitest.mjs');
    const run = spawnSync(process.execPath, [vitestBin, 'run', '--config', wrapper], { cwd: dir, env: env as NodeJS.ProcessEnv, encoding: 'utf8', timeout: 150_000 });
    const files = fs.existsSync(traces) ? fs.readdirSync(traces).filter((f) => f.endsWith('.jsonl')) : [];
    const steps = files.flatMap((f) => fs.readFileSync(path.join(traces, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Step));
    return { status: run.status, output: `${run.stdout}\n${run.stderr}`, steps, files };
}

beforeAll(() => {
    work = fs.mkdtempSync(path.join(pkgRoot, '.tmp-trace-e2e-'));
    bundle = path.join(work, 'bundle');
    const build = spawnSync(process.execPath, ['esbuild.mjs', '--trace-recorder', bundle], { cwd: pkgRoot, encoding: 'utf8', timeout: 120_000 });
    if (build.status !== 0) throw new Error(`trace recorder build failed:\n${build.stdout}\n${build.stderr}`);
}, 150_000);

afterAll(() => { fs.rmSync(work, { recursive: true, force: true }); });

const EXPECTED = [
    { fn: 'quad', line: 5, args: { n: '3' }, ret: '12' },
    { fn: 'double', line: 1, args: { n: '3' }, ret: '6' },
    { fn: 'double', line: 1, args: { n: '6' }, ret: '12' },
    { fn: 'later', line: 9, args: { password: '‹redacted›', n: '1' }, ret: '2' },
];

describe('trace recorder, end to end through vitest', () => {
    for (const withConfig of [false, true]) {
        it(`records a vitest run ${withConfig ? 'merged into the project\'s own config' : 'of a project with no config'}`, () => {
            const dir = makeFixture(withConfig ? 'with-config' : 'no-config', withConfig);
            const { status, output, steps, files } = runVitest(dir, withConfig);
            expect(status, output).toBe(0);
            expect(files.length, output).toBeGreaterThanOrEqual(1);
            // Only the project's own source: no test file, no wrapper config, no recorder file.
            expect(new Set(steps.map((s) => s.file))).toEqual(new Set(['src/math.ts']));
            expect(steps.map(({ fn, line, args, ret }) => ({ fn, line, args, ret }))).toEqual(EXPECTED);
            expect(JSON.stringify(steps)).not.toContain('hunter2');
        }, 180_000);
    }
});
