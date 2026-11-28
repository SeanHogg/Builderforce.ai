import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeValue, installTraceRuntime, MAX_VALUE_CHARS, type TraceRuntimeHost } from './traceRuntime.js';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-trace-rt-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

type Bound = <T>(name: string, line: number, params: readonly string[], args: ArrayLike<unknown>, thunk: () => T) => T;

function setup(host: TraceRuntimeHost = {}) {
    const target: Record<string, unknown> = {};
    const errors: string[] = [];
    const rt = installTraceRuntime(
        { BUILDERFORCE_TRACE_ROOT: dir, BUILDERFORCE_TRACE_DIR: path.join(dir, 'out'), BUILDERFORCE_TRACE_RUN: 'run' },
        { target, pid: 7, stderr: (l) => errors.push(l), ...host },
    )!;
    const bound = (target.__bfTraceFor as (f: string) => Bound)('src/a.ts');
    const lines = (): Array<Record<string, unknown>> => {
        rt.flush();
        if (!fs.existsSync(rt.file)) return [];
        return fs.readFileSync(rt.file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
    };
    return { rt, bound, lines, errors, target };
}

describe('describeValue', () => {
    it('describes values without invoking user code', () => {
        const trap = { get boom(): never { throw new Error('getter ran'); }, toString() { throw new Error('toString ran'); }, toJSON() { throw new Error('toJSON ran'); } };
        class Thing { get x(): never { throw new Error('getter ran'); } }
        expect(describeValue(trap)).toBe('{boom, toString, toJSON}');
        expect(describeValue(new Thing())).toBe('Thing{…}');
        const proxy = new Proxy({}, { get() { throw new Error('trap ran'); }, ownKeys() { throw new Error('trap ran'); } });
        expect(describeValue(proxy)).toBe('Proxy');
        const throwingName = Object.defineProperty(() => 1, 'name', { get() { throw new Error('name getter ran'); } });
        expect(describeValue(throwingName)).toBe('ƒ');
    });

    it('covers primitives, functions, collections and errors', () => {
        expect(describeValue(12)).toBe('12');
        expect(describeValue(null)).toBe('null');
        expect(describeValue(undefined)).toBe('undefined');
        expect(describeValue(true)).toBe('true');
        expect(describeValue(10n)).toBe('10');
        expect(describeValue(function namedFn() { /* empty */ })).toBe('ƒ namedFn');
        expect(describeValue([1, 2, 3])).toBe('Array(3)');
        expect(describeValue({})).toBe('{}');
        expect(describeValue({ a: 1, b: 2 })).toBe('{a, b}');
        expect(describeValue(new Map([[1, 2]]))).toBe('Map(1)');
        expect(describeValue(new Error('bad thing'))).toBe('Error: bad thing');
        expect(describeValue(new TypeError('x'))).toBe('TypeError: x');
        expect(describeValue(Promise.resolve(1))).toBe('Promise');
        expect(describeValue(Object.create(null))).toBe('{}');
    });

    it('keeps a value to one line of at most the cap', () => {
        const long = describeValue('x'.repeat(500));
        expect(long).toHaveLength(MAX_VALUE_CHARS);
        expect(long.endsWith('…')).toBe(true);
        expect(describeValue('a\nb\r\n  c')).toBe('a b c');
        expect(describeValue({ k: 1, ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`key${i}`, i])) }).length).toBeLessThanOrEqual(MAX_VALUE_CHARS);
    });
});

describe('installTraceRuntime', () => {
    it('does nothing without a root and an output directory', () => {
        expect(installTraceRuntime({}, { target: {} })).toBeUndefined();
        expect(installTraceRuntime({ BUILDERFORCE_TRACE_ROOT: dir }, { target: {} })).toBeUndefined();
    });

    it('names the run and file per process and per worker thread', () => {
        expect(setup().rt.runId).toBe('run-7');
        const worker = setup({ threadId: 3 });
        expect(worker.rt.runId).toBe('run-7-t3');
        expect(path.basename(worker.rt.file)).toBe('run-7-t3.jsonl');
    });

    it('records calls in the order they were ENTERED, with args and ret, and returns the thunk result', () => {
        const { bound, lines } = setup();
        const inner = (n: number): number => bound('inner', 10, ['n'], [n], () => n * 2);
        const outer = (n: number): number => bound('outer', 1, ['n', 'extra'], [n, 'x'], () => inner(n) + inner(n + 1));
        expect(outer(1)).toBe(6);
        const written = lines();
        expect(written.map((l) => l.fn)).toEqual(['outer', 'inner', 'inner']);
        expect(written[0]).toMatchObject({ run: 'run-7', file: 'src/a.ts', fn: 'outer', line: 1, args: { n: '1', extra: 'x' }, ret: '6' });
        expect(written[1]).toMatchObject({ args: { n: '1' }, ret: '2' });
        expect(typeof written[0]!.at).toBe('string');
    });

    it('uses the real clock: fake timers neither move `at` nor hold back the pending-ret flush', () => {
        vi.useFakeTimers({ now: new Date('2001-01-01T00:00:00Z') });
        try {
            const { bound, lines } = setup();
            bound('f', 1, [], [], () => 1);
            vi.setSystemTime(new Date('2001-01-01T00:10:00Z'));
            const at = String(lines()[0]!.at);
            expect(new Date(at).getFullYear()).toBeGreaterThan(2020);
        } finally {
            vi.useRealTimers();
        }
    });

    it('records the ret of a promise once it settles, and a rejection as !Name: message', async () => {
        const { bound, lines } = setup();
        const ok = await bound('ok', 1, [], [], async () => 'done');
        expect(ok).toBe('done');
        await expect(bound('bad', 2, [], [], async () => { throw new RangeError('nope'); })).rejects.toThrow('nope');
        const written = lines();
        expect(written.find((l) => l.fn === 'ok')!.ret).toBe('done');
        expect(written.find((l) => l.fn === 'bad')!.ret).toBe('!RangeError: nope');
    });

    it('records a throw as !Name: message and rethrows it', () => {
        const { bound, lines } = setup();
        expect(() => bound('boom', 1, [], [], () => { throw new TypeError('sync fail'); })).toThrow('sync fail');
        expect(lines()[0]!.ret).toBe('!TypeError: sync fail');
    });

    it('stops recording at the step cap and passes through afterwards', () => {
        const { bound, lines, rt } = setup({ maxSteps: 3 });
        const results = Array.from({ length: 10 }, (_, i) => bound('f', 1, ['i'], [i], () => i));
        expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
        expect(lines()).toHaveLength(3);
        expect(rt.stopped()).toBe(true);
    });

    it('stops before the file would pass the byte cap', () => {
        const { bound, lines } = setup({ maxBytes: 2_000 });
        for (let i = 0; i < 200; i++) bound('f', 1, ['i'], [i], () => i);
        const written = lines();
        expect(written.length).toBeGreaterThan(0);
        expect(written.length).toBeLessThan(200);
        expect(fs.statSync(path.join(dir, 'out', 'run-7.jsonl')).size).toBeLessThanOrEqual(2_000);
    });

    it('does not record while it is recording (re-entrancy), and still runs the thunk', () => {
        let reentered = false;
        const { bound, lines } = setup({
            now: () => {
                reentered = true;
                expect(bound('nested', 1, [], [], () => 'ran')).toBe('ran');
                return new Date(0);
            },
        });
        expect(bound('outer', 1, [], [], () => 1)).toBe(1);
        expect(reentered).toBe(true);
        expect(lines().map((l) => l.fn)).toEqual(['outer']);
    });

    it('turns tracing off with ONE stderr line on a write error, never throwing into the program', () => {
        const blocker = path.join(dir, 'blocked');
        fs.writeFileSync(blocker, 'a file where the trace directory should be');
        const errors: string[] = [];
        const target: Record<string, unknown> = {};
        const rt = installTraceRuntime(
            { BUILDERFORCE_TRACE_ROOT: dir, BUILDERFORCE_TRACE_DIR: path.join(blocker, 'sub'), BUILDERFORCE_TRACE_RUN: 'r' },
            { target, pid: 1, stderr: (l) => errors.push(l) },
        )!;
        const bound = (target.__bfTraceFor as (f: string) => Bound)('a.ts');
        expect(bound('f', 1, [], [], () => 5)).toBe(5);
        rt.flush();
        expect(bound('g', 1, [], [], () => 6)).toBe(6);
        rt.flush();
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatch(/^\[builderforce-trace\] /);
        expect(rt.stopped()).toBe(true);
    });

    it('is installed once per holder', () => {
        const target: Record<string, unknown> = {};
        const env = { BUILDERFORCE_TRACE_ROOT: dir, BUILDERFORCE_TRACE_DIR: dir };
        expect(installTraceRuntime(env, { target })).toBe(installTraceRuntime(env, { target }));
    });

    it('shares ONE recorder across the globals of one process (vm pools)', () => {
        const key = Symbol.for('builderforce.traceRuntime');
        const env = { BUILDERFORCE_TRACE_ROOT: dir, BUILDERFORCE_TRACE_DIR: path.join(dir, 'vm'), BUILDERFORCE_TRACE_RUN: 'vm' };
        const holder = process as unknown as Record<symbol, unknown>;
        const before = holder[key];
        delete holder[key];
        try {
            const first = installTraceRuntime(env)!;
            // A second global (a vm-pool test file) installs again: it gets the process's recorder, not a new one.
            delete (globalThis as Record<string, unknown>).__bfTraceFor;
            const second = installTraceRuntime(env)!;
            expect(second).toBe(first);
            expect(holder[key]).toBe(first);
            expect(typeof (globalThis as Record<string, unknown>).__bfTraceFor).toBe('function');
            first.close();
        } finally {
            delete (globalThis as Record<string, unknown>).__bfTraceFor;
            if (before) holder[key] = before; else delete holder[key];
        }
    });

    it('never attaches to a promise a NON-async function returned: its unhandled rejection still surfaces', async () => {
        const { bound, lines } = setup();
        const seen: unknown[] = [];
        const saved = process.listeners('unhandledRejection');
        process.removeAllListeners('unhandledRejection');
        process.on('unhandledRejection', (reason) => seen.push(reason));
        try {
            bound('leaky', 1, [], [], () => Promise.reject(new Error('dropped')));
            await new Promise((resolve) => setTimeout(resolve, 50));
            expect(seen.map((r) => (r as Error).message)).toEqual(['dropped']);
            expect(lines()[0]!.ret).toBe('Promise');
        } finally {
            process.removeAllListeners('unhandledRejection');
            for (const l of saved) process.on('unhandledRejection', l as never);
        }
    });

    it('an ASYNC function whose rejection nobody handles still surfaces it, once', async () => {
        const { bound } = setup();
        const seen: unknown[] = [];
        const saved = process.listeners('unhandledRejection');
        process.removeAllListeners('unhandledRejection');
        process.on('unhandledRejection', (reason) => seen.push(reason));
        try {
            bound('leakyAsync', 1, [], [], async () => { throw new Error('dropped too'); });
            await new Promise((resolve) => setTimeout(resolve, 50));
            expect(seen.map((r) => (r as Error).message)).toEqual(['dropped too']);
        } finally {
            process.removeAllListeners('unhandledRejection');
            for (const l of saved) process.on('unhandledRejection', l as never);
        }
    });

    it('redacts the values of sensitive parameters, and sensitive keys in an object summary', () => {
        const { bound, lines } = setup();
        bound('login', 1, ['user', 'password', 'apiKey', 'authToken', 'opts'], ['ann', 'hunter2', 'k-123', 'tok', { name: 'x', secret: 's', session_id: 1 }], () => 1);
        expect(lines()[0]!.args).toEqual({
            user: 'ann',
            password: '‹redacted›',
            apiKey: '‹redacted›',
            authToken: '‹redacted›',
            opts: '{name, secret: ‹redacted›, session_id: ‹redacted›}',
        });
        expect(JSON.stringify(lines())).not.toContain('hunter2');
    });

    it('writes a line still waiting for its ret after ~1s without it, so one hung promise holds nothing back', () => {
        let ms = 1_000_000;
        const { bound, lines } = setup({ clock: () => ms });
        bound('hang', 1, [], [], async () => new Promise(() => { /* never settles */ }));
        bound('after', 2, [], [], () => 1);
        expect(lines()).toEqual([]);
        ms += 1_500;
        const written = lines();
        expect(written.map((l) => l.fn)).toEqual(['hang', 'after']);
        expect(written[0]).not.toHaveProperty('ret');
        expect(written[1]!.ret).toBe('1');
    });
});

describe('describeValue on the hot path', () => {
    it('does not run a Proxy\'s traps, in the prototype chain either', () => {
        const trap = { getPrototypeOf() { throw new Error('trap ran'); }, getOwnPropertyDescriptor() { throw new Error('trap ran'); }, get() { throw new Error('trap ran'); } };
        const inherited = Object.create(new Proxy({}, trap)) as object;
        expect(() => describeValue(inherited)).not.toThrow();
        expect(describeValue(inherited)).toBe('Object{…}');
    });

    it('summarizes a huge object and a huge string with bounded work', () => {
        const huge: Record<string, number> = {};
        for (let i = 0; i < 50_000; i++) huge[`k${i}`] = i;
        expect(describeValue(huge)).toBe('{k0, k1, k2, k3, k4, k5, k6, k7…}');
        expect(describeValue('x'.repeat(5_000_000))).toHaveLength(MAX_VALUE_CHARS);
    });
});
