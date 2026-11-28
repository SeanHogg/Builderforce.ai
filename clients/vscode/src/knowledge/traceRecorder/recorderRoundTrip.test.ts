import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readRunTraces, MAX_STEPS_PER_RUN, TRACE_DIR, type CoverageRoot } from '@builderforce/agent-tools/knowledge';
import { installTraceRuntime } from './traceRuntime.js';

type Bound = <T>(name: string, line: number, params: readonly string[], args: ArrayLike<unknown>, thunk: () => T) => T;

let root: string;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-trace-rt-')); });
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });

/** A `CoverageRoot` over the real file system, as the reader needs. */
function diskRoot(rootPath: string): CoverageRoot {
    return {
        rootPath,
        fs: {
            readDirectory: async (p: string) => fs.readdirSync(p, { withFileTypes: true }).map((e) => [e.name, e.isDirectory() ? 'dir' : 'file'] as [string, 'file' | 'dir']),
            stat: async (p: string) => { const s = fs.statSync(p); return { size: s.size, mtime: s.mtimeMs }; },
            readFile: async (p: string) => new Uint8Array(fs.readFileSync(p)),
        },
    } as unknown as CoverageRoot;
}

describe('recorder ↔ readRunTraces', () => {
    it('reads back exactly the steps the runtime wrote', async () => {
        const target: Record<string, unknown> = {};
        const rt = installTraceRuntime(
            { BUILDERFORCE_TRACE_ROOT: root, BUILDERFORCE_TRACE_DIR: path.join(root, TRACE_DIR), BUILDERFORCE_TRACE_RUN: 'vitest' },
            { target, pid: 42 },
        )!;
        const forA = (target.__bfTraceFor as (f: string) => Bound)('src/a.ts');
        const forB = (target.__bfTraceFor as (f: string) => Bound)('lib/b.ts');
        const b = (x: string): string => forB('b', 3, ['x'], [x], () => x.toUpperCase());
        const a = (n: number, label: string): number => forA('a', 7, ['n', 'label'], [n, label], () => { b(label); return n + 1; });
        a(1, 'one');
        expect(() => forA('fails', 12, [], [], () => { throw new Error('nope'); })).toThrow();
        await forA('later', 20, ['v'], [{ k: 1 }], async () => [1, 2]);
        rt.flush();

        const read = await readRunTraces(diskRoot(root));
        expect(read.skippedLines).toBe(0);
        expect(read.runs).toHaveLength(1);
        expect(read.runs[0]!.id).toBe('vitest-42');
        expect(read.runs[0]!.steps).toEqual([
            { path: 'src/a.ts', fn: 'a', line: 7, args: { n: '1', label: 'one' }, ret: '2' },
            { path: 'lib/b.ts', fn: 'b', line: 3, args: { x: 'one' }, ret: 'ONE' },
            { path: 'src/a.ts', fn: 'fails', line: 12, ret: '!Error: nope' },
            { path: 'src/a.ts', fn: 'later', line: 20, args: { v: '{k}' }, ret: 'Array(2)' },
        ]);
    });

    it('never writes more steps than the reader keeps for a run', async () => {
        const target: Record<string, unknown> = {};
        const rt = installTraceRuntime({ BUILDERFORCE_TRACE_ROOT: root, BUILDERFORCE_TRACE_DIR: path.join(root, TRACE_DIR) }, { target, pid: 1 })!;
        const f = (target.__bfTraceFor as (file: string) => Bound)('src/a.ts');
        for (let i = 0; i < MAX_STEPS_PER_RUN + 50; i++) f('f', 1, [], [], () => i);
        rt.flush();
        const read = await readRunTraces(diskRoot(root));
        expect(read.skippedLines).toBe(0);
        expect(read.runs[0]!.steps).toHaveLength(MAX_STEPS_PER_RUN);
    });
});
