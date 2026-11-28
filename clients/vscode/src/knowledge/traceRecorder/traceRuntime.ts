/**
 * traceRecorder/traceRuntime.ts — the recorder that runs INSIDE the traced process.
 *
 * `installTraceRuntime(env)` defines `globalThis.__bfTraceFor(file)`: the per-module binder that instrumented
 * code (`instrumentSource.ts`) calls as `__bfT(name, line, paramNames, args, thunk)`. Each call records one
 * `.jsonl` line (the shape `readRunTraces` reads) in the order calls were ENTERED, then runs the thunk; a
 * returned Promise gets its `ret` once it settles, a throw gets `ret: "!Name: message"` and is rethrown.
 *
 * Contained: values are described without running user code (no getter, `toString` or `toJSON`), a call
 * made while recording is not recorded, recording stops at the per-run caps, and a write error disables
 * tracing with ONE stderr line — nothing here ever throws into the traced program.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { isMainThread, threadId } from 'node:worker_threads';
import { types } from 'node:util';
import { MAX_STEPS_PER_RUN, MAX_TRACE_FILE_BYTES } from '@builderforce/agent-tools/run-traces';
import { MAX_RECORDED_ARGS, MAX_VALUE_CHARS, REDACTED, SENSITIVE_NAME } from './recordedValues.js';

export { MAX_VALUE_CHARS };

export const ENV_ROOT = 'BUILDERFORCE_TRACE_ROOT';
export const ENV_DIR = 'BUILDERFORCE_TRACE_DIR';
export const ENV_RUN = 'BUILDERFORCE_TRACE_RUN';

/** Keys listed for a plain object. */
const MAX_KEYS = 8;
/** The buffer is written once it holds this many bytes. */
const FLUSH_BYTES = 64 * 1024;
/** Room kept for a line's `ret` when its size is reserved at entry. */
const RET_RESERVE_BYTES = 24;
/** How often finished lines are written. */
const FLUSH_INTERVAL_MS = 500;
/** The real clock and timer, captured when this module is evaluated: a test's fake timers (vi.useFakeTimers) replace the globals later and must not move `at` or the pending-ret flush. */
const RealDate = Date;
const realNow = Date.now.bind(Date);
const realSetInterval = setInterval;
/** A line still waiting for its `ret` this long is written without it, so a never-settling promise holds nothing back. */
const PENDING_RET_MS = 1000;

type Pass = <T>(name: string, line: number, params: readonly string[], args: ArrayLike<unknown>, thunk: () => T) => T;

export interface TraceRuntimeEnv {
    [ENV_ROOT]?: string;
    [ENV_DIR]?: string;
    [ENV_RUN]?: string;
}

/** What the runtime reads from its host; every field defaults to the real process (tests inject). */
export interface TraceRuntimeHost {
    target?: Record<string, unknown>;
    pid?: number;
    /** Worker thread id, or undefined on the main thread. */
    threadId?: number;
    maxSteps?: number;
    maxBytes?: number;
    now?: () => Date;
    /** Milliseconds clock for the pending-ret flush (default: the real clock captured at module load). */
    clock?: () => number;
    stderr?: (line: string) => void;
}

export interface TraceRuntime {
    runId: string;
    /** Absolute path of this process's `.jsonl`. */
    file: string;
    /** Writes every finished line now. */
    flush(): void;
    /** Writes everything, lines still in flight without their `ret`, and closes the file (a later call reopens it). Runs on process exit; a test runner that kills its workers calls it itself. */
    close(): void;
    /** Steps recorded so far. */
    steps(): number;
    /** True once recording stopped (cap reached or a write failed). */
    stopped(): boolean;
}

/** Keyed on the real PROCESS (not `globalThis`): vm-context pools give every test file its own global, but one process. */
const GLOBAL_KEY = Symbol.for('builderforce.traceRuntime');

const oneLine = (s: string): string => s.replace(/\s*[\r\n]+\s*/g, ' ');
const clip = (s: string): string => {
    // Only the head can survive, so a huge string is cut BEFORE the regex walks it.
    const flat = oneLine(s.length > MAX_VALUE_CHARS * 2 ? s.slice(0, MAX_VALUE_CHARS * 2) : s);
    return flat.length > MAX_VALUE_CHARS ? `${flat.slice(0, MAX_VALUE_CHARS - 1)}…` : flat;
};

/** An own-or-inherited DATA property's value; accessors are never invoked, and a Proxy (its traps are user code) is never asked. */
function dataProp(obj: object, key: string): unknown {
    let cur: object | null = obj;
    for (let depth = 0; cur && depth < 8; depth++) {
        if (types.isProxy(cur)) return undefined;
        const d = Object.getOwnPropertyDescriptor(cur, key);
        if (d) return 'value' in d ? d.value : undefined;
        cur = Object.getPrototypeOf(cur) as object | null;
    }
    return undefined;
}

const nameOf = (v: object): string => {
    const name = dataProp(v, 'name');
    return typeof name === 'string' ? name : '';
};

function className(obj: object): string {
    const proto = Object.getPrototypeOf(obj) as object | null;
    const ctor = proto ? dataProp(proto, 'constructor') : undefined;
    return typeof ctor === 'function' ? nameOf(ctor) : '';
}

/** `Name: message` of an error, read without invoking an accessor. */
function errorText(error: unknown): string {
    if (error && typeof error === 'object') {
        const name = dataProp(error, 'name');
        const message = dataProp(error, 'message');
        return clip(`${typeof name === 'string' && name ? name : 'Error'}: ${typeof message === 'string' ? message : ''}`);
    }
    return clip(`Error: ${describeValue(error)}`);
}

/**
 * The first few own enumerable key names of a plain (non-Proxy) object, `…` when there are more. A counted `for…in`
 * with an early stop instead of `Object.keys`, so an object with thousands of keys costs a handful of steps (V8 walks
 * its enum cache lazily; the prototype is `Object.prototype` or null here, so only an `Object.prototype` pollution
 * would add keys and `hasOwn` skips those). A sensitive key name is listed with its value redacted.
 */
function summarizeKeys(obj: object): string {
    const shown: string[] = [];
    let more = false;
    for (const key in obj) {
        if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
        if (shown.length >= MAX_KEYS) { more = true; break; }
        shown.push(SENSITIVE_NAME.test(key) ? `${key}: ${REDACTED}` : key);
    }
    return `${shown.join(', ')}${more ? '…' : ''}`;
}

/**
 * A short single-line description of `value` that never runs user code: primitives as-is, functions as
 * `ƒ name`, arrays as `Array(n)`, plain objects as `{a, b…}`, class instances as `Name{…}`.
 */
export function describeValue(value: unknown): string {
    try {
        switch (typeof value) {
            case 'string': return clip(value);
            case 'number': case 'boolean': case 'bigint': return String(value);
            case 'undefined': return 'undefined';
            case 'symbol': return clip(String(value));
            case 'function': return clip(`ƒ ${nameOf(value)}`.trimEnd());
            default: break;
        }
        if (value === null) return 'null';
        const obj = value as object;
        if (types.isProxy(obj)) return 'Proxy';
        if (types.isPromise(obj)) return 'Promise';
        if (types.isNativeError(obj)) return errorText(obj);
        if (Array.isArray(obj)) return `Array(${obj.length})`;
        if (types.isDate(obj)) return clip(Date.prototype.toISOString.call(obj));
        if (types.isMap(obj)) return `Map(${(Object.getOwnPropertyDescriptor(Map.prototype, 'size')!.get as () => number).call(obj)})`;
        if (types.isSet(obj)) return `Set(${(Object.getOwnPropertyDescriptor(Set.prototype, 'size')!.get as () => number).call(obj)})`;
        if (types.isTypedArray(obj)) return clip(className(obj) || 'TypedArray');
        if (types.isArrayBuffer(obj)) return 'ArrayBuffer';
        if (types.isRegExp(obj)) return clip(RegExp.prototype.toString.call(obj));
        const proto = Object.getPrototypeOf(obj) as object | null;
        if (proto === null || proto === Object.prototype) {
            return clip(`{${summarizeKeys(obj)}}`);
        }
        return clip(`${className(obj) || 'Object'}{…}`);
    } catch {
        return '?';
    }
}

interface Slot {
    rec: Record<string, unknown>;
    text?: string;
    reserved: number;
    /** When the call was entered (ms); a line waiting for its `ret` past `PENDING_RET_MS` is written without it. */
    born: number;
    /** Written to the file already: a late `ret` is dropped. */
    written?: boolean;
}

/** The runtime's state for ONE process (or worker thread). */
class Recorder implements TraceRuntime {
    readonly runId: string;
    readonly file: string;
    private readonly maxSteps: number;
    private readonly maxBytes: number;
    private readonly now: () => Date;
    private readonly clock: () => number;
    private readonly stderr: (line: string) => void;
    private slots: Slot[] = [];
    private pendingBytes = 0;
    private reserved = 0;
    private written = 0;
    private count = 0;
    private fd: number | undefined;
    private failed = false;
    private capped = false;
    private busy = false;
    private readonly bound = new Map<string, Pass>();

    constructor(dir: string, run: string, host: TraceRuntimeHost) {
        const thread = host.threadId !== undefined ? host.threadId : (isMainThread ? undefined : threadId);
        this.runId = `${run}-${host.pid ?? process.pid}${thread !== undefined ? `-t${thread}` : ''}`;
        this.file = path.join(dir, `${this.runId}.jsonl`);
        this.maxSteps = host.maxSteps ?? MAX_STEPS_PER_RUN;
        this.maxBytes = host.maxBytes ?? MAX_TRACE_FILE_BYTES;
        this.now = host.now ?? (() => new RealDate(realNow()));
        this.clock = host.clock ?? realNow;
        this.stderr = host.stderr ?? ((line) => { try { process.stderr.write(`${line}\n`); } catch { /* nothing to report to */ } });
    }

    steps(): number { return this.count; }
    stopped(): boolean { return this.failed || this.capped; }

    for(file: string): Pass {
        let pass = this.bound.get(file);
        if (!pass) {
            pass = ((name, line, params, args, thunk) => this.call(file, name, line, params, args, thunk)) as Pass;
            this.bound.set(file, pass);
        }
        return pass;
    }

    /** A write problem: tracing is off, with ONE stderr line. */
    private fail(reason: string, error?: unknown): void {
        const first = !this.failed;
        this.failed = true;
        this.slots = [];
        if (first) this.stderr(`[builderforce-trace] ${reason}${error ? `: ${String((error as { message?: unknown })?.message ?? error)}` : ''}`);
    }

    private enter(file: string, name: string, line: number, params: readonly string[], args: ArrayLike<unknown>): Slot | undefined {
        if (this.failed || this.capped || this.busy) return undefined;
        if (this.count >= this.maxSteps) { this.capped = true; return undefined; }
        this.busy = true;
        try {
            const rec: Record<string, unknown> = { run: this.runId, at: this.now().toISOString(), file, fn: name, line };
            const named: Record<string, string> = Object.create(null) as Record<string, string>;
            let any = false;
            for (let i = 0; i < params.length && i < MAX_RECORDED_ARGS; i++) {
                const param = params[i]!;
                named[param] = SENSITIVE_NAME.test(param) ? REDACTED : describeValue(args[i]);
                any = true;
            }
            if (any) rec.args = named;
            const cost = Buffer.byteLength(JSON.stringify(rec)) + 1 + RET_RESERVE_BYTES;
            if (this.reserved + cost > this.maxBytes) { this.capped = true; return undefined; }
            this.reserved += cost;
            this.count++;
            const slot: Slot = { rec, reserved: cost, born: this.clock() };
            this.slots.push(slot);
            return slot;
        } catch {
            return undefined;
        } finally {
            this.busy = false;
        }
    }

    private settle(slot: Slot | undefined, ret: () => string): void {
        if (!slot || this.failed || slot.text !== undefined || slot.written) return;
        const was = this.busy;
        this.busy = true;
        try {
            slot.rec.ret = ret();
            slot.text = JSON.stringify(slot.rec);
            const actual = Buffer.byteLength(slot.text) + 1;
            this.reserved += actual - slot.reserved;
            slot.reserved = actual;
            this.pendingBytes += slot.text.length;
            if (this.pendingBytes >= FLUSH_BYTES) this.flush();
        } catch {
            // A line that cannot be built is written without its `ret` on exit.
        } finally {
            this.busy = was;
        }
    }

    private call<T>(file: string, name: string, line: number, params: readonly string[], args: ArrayLike<unknown>, thunk: () => T): T {
        const slot = this.enter(file, name, line, params, args);
        if (!slot) return thunk();
        let result: T;
        try {
            result = thunk();
        } catch (error) {
            this.settle(slot, () => `!${errorText(error)}`);
            throw error;
        }
        if (result && typeof result === 'object' && types.isPromise(result) && types.isAsyncFunction(thunk)) {
            // The thunk of an `async` function: its promise is OURS (the program only ever sees what we return), so it is
            // observed with the intrinsic `then` and the program gets the DERIVED promise. The original is handled by us,
            // the derived one rejects exactly as the program's own would, so an ignored rejection still surfaces as
            // `unhandledRejection`.
            return Promise.prototype.then.call(
                result,
                (v: unknown) => { this.settle(slot, () => describeValue(v)); return v; },
                (e: unknown) => { this.settle(slot, () => `!${errorText(e)}`); throw e; },
            ) as unknown as T;
        }
        // A non-async function's returned promise is the PROGRAM's: attaching a handler would mark its rejection handled.
        this.settle(slot, () => describeValue(result));
        return result;
    }

    private open(): number | undefined {
        if (this.fd !== undefined) return this.fd;
        try {
            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            this.fd = fs.openSync(this.file, 'a');
            return this.fd;
        } catch (error) {
            this.fail('cannot open the trace file, tracing is off', error);
            return undefined;
        }
    }

    /**
     * Writes the lines at the front of the buffer (call order): the finished ones, and any still waiting for their `ret`
     * longer than `PENDING_RET_MS` (written without it). `all` writes everything, finished or not.
     */
    private drain(all: boolean): void {
        if (this.slots.length === 0 || this.failed) return;
        const now = this.clock();
        let upTo = 0;
        while (upTo < this.slots.length) {
            const slot = this.slots[upTo]!;
            if (!all && slot.text === undefined && now - slot.born < PENDING_RET_MS) break;
            upTo++;
        }
        if (upTo === 0) return;
        const taken = this.slots.splice(0, upTo);
        let chunk = '';
        for (const slot of taken) {
            const text = slot.text ?? JSON.stringify(slot.rec);
            const bytes = Buffer.byteLength(text) + 1;
            if (this.written + Buffer.byteLength(chunk) + bytes > this.maxBytes) { this.capped = true; break; }
            chunk += `${text}\n`;
            slot.written = true;
            if (slot.text !== undefined) this.pendingBytes = Math.max(0, this.pendingBytes - text.length);
        }
        if (!chunk) return;
        const fd = this.open();
        if (fd === undefined) return;
        try {
            fs.writeSync(fd, chunk);
            this.written += Buffer.byteLength(chunk);
        } catch (error) {
            this.fail('cannot write the trace file, tracing is off', error);
        }
    }

    flush(): void { this.drain(false); }

    close(): void {
        const was = this.busy;
        this.busy = true;
        try {
            this.drain(true);
            if (this.fd !== undefined) { fs.closeSync(this.fd); this.fd = undefined; }
        } catch {
            // Exit must never throw.
        } finally {
            this.busy = was;
        }
    }
}

/** Installs the recorder on `globalThis` (once per process/thread) and returns it; undefined when the env asks for nothing. */
export function installTraceRuntime(env: TraceRuntimeEnv, host: TraceRuntimeHost = {}): TraceRuntime | undefined {
    const root = env[ENV_ROOT];
    const dir = env[ENV_DIR];
    if (!root || !dir) return undefined;
    // The recorder lives on the PROCESS (one file, one cap, one exit listener, one interval however many globals a
    // vm pool creates); the `__bfTraceFor` binder instrumented code reads is defined on THIS global.
    const holder = (host.target ?? process) as unknown as Record<string | symbol, unknown>;
    const binders = (host.target ?? globalThis) as Record<string | symbol, unknown>;
    let recorder = holder[GLOBAL_KEY] as Recorder | undefined;
    if (!recorder) {
        recorder = new Recorder(dir, env[ENV_RUN] || 'run', host);
        holder[GLOBAL_KEY] = recorder;
        if (!host.target) {
            const live = recorder;
            process.on('exit', () => live.close());
            const timer = realSetInterval(() => live.flush(), FLUSH_INTERVAL_MS);
            timer.unref();
        }
    }
    const shared = recorder;
    Object.defineProperty(binders, '__bfTraceFor', { value: (file: string) => shared.for(file), configurable: true, writable: true, enumerable: false });
    return recorder;
}
