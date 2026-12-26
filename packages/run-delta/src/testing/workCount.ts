/**
 * testing/workCount.ts — how much WORK a call does, counted instead of timed, so a scaling test gives the same
 * answer on a loaded runner. Not exported from the package. Two sources, summed:
 *
 *  - V8's precise block coverage: every function call and loop turn of this repository's source;
 *  - {@link NATIVE}: the items or characters a built-in string, array or regex call walks, which coverage cannot see
 *    (`xs.includes(x)` per item is a quadratic with no loop of ours).
 *
 * Not counted: steps a regex takes back while matching, and garbage collection.
 */

import { Session, type Profiler } from 'node:inspector/promises';

type Method = (this: never, ...args: never[]) => unknown;
/** What one call walked: its receiver, arguments and result. */
type Walked = (self: never, args: never[], result: never) => number;

const whole: Walked = (self: { length: number }) => self.length;
/** Up to the hit, from the start position; everything left when there is none. */
const upToHit: Walked = (self: { length: number }, args: unknown[], at: number) =>
    Math.max(1, (at < 0 ? self.length : at + 1) - (typeof args[1] === 'number' ? args[1] : 0));

const NATIVE: ReadonlyArray<readonly [object, string, Walked]> = [
    [String.prototype, 'slice', (_self, _args, result: string) => result.length],
    [String.prototype, 'indexOf', upToHit],
    [String.prototype, 'includes', whole],
    [String.prototype, 'split', whole],
    [String.prototype, 'trim', whole],
    [Array.prototype, 'indexOf', upToHit],
    [Array.prototype, 'includes', whole],
    [Array.prototype, 'slice', (_self, _args, result: unknown[]) => result.length],
    [Array.prototype, 'concat', (_self, _args, result: unknown[]) => result.length],
    [Array.prototype, 'join', whole],
    [Array.prototype, 'sort', whole],
];

/** Runs `run` with the built-ins patched to add what they walk; the originals are always put back. */
function countNative(run: () => void): number {
    let walked = 0;
    const originals = NATIVE.map(([proto, name]) => Object.getOwnPropertyDescriptor(proto, name)!);
    const exec = Object.getOwnPropertyDescriptor(RegExp.prototype, 'exec')!;
    const nativeExec = RegExp.prototype.exec;
    NATIVE.forEach(([proto, name, size], i) => {
        const native = originals[i]!.value as Method;
        Object.defineProperty(proto, name, {
            ...originals[i], value(this: never, ...args: never[]) {
                const result = native.apply(this, args);
                walked += size(this, args, result as never);
                return result;
            },
        });
    });
    // `test`, `replace`, `match` and `matchAll` all go through a patched `exec`.
    Object.defineProperty(RegExp.prototype, 'exec', {
        ...exec, value(this: RegExp, text: string) {
            const from = this.global || this.sticky ? this.lastIndex : 0;
            const m = nativeExec.call(this, text);
            const anchored = this.sticky || (this.source.startsWith('^') && !this.multiline);
            walked += Math.max(1, m ? m.index + m[0].length - from : anchored ? 1 : String(text).length - from);
            return m;
        },
    });
    try {
        run();
    } finally {
        NATIVE.forEach(([proto, name], i) => Object.defineProperty(proto, name, originals[i]!));
        Object.defineProperty(RegExp.prototype, 'exec', exec);
    }
    return walked;
}

export interface WorkCounter {
    /** The work of one synchronous call. */
    count(run: () => void): Promise<number>;
    stop(): Promise<void>;
}

/**
 * Starts counting for this process. Start it BEFORE the measured code first runs: V8 adds block counters to a function
 * when it compiles it, and keep it running between counts.
 */
export async function startWorkCounter(): Promise<WorkCounter> {
    const session = new Session();
    session.connect();
    await session.post('Profiler.enable');
    await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    const blocks = async (): Promise<number> => {
        const { result } = await session.post('Profiler.takePreciseCoverage') as Profiler.TakePreciseCoverageReturnType;
        return result.filter((s) => s.url.includes('/packages/') && !s.url.includes('/testing/workCount'))
            .flatMap((s) => s.functions).flatMap((f) => f.ranges).reduce((n, r) => n + r.count, 0);
    };
    return {
        async count(run) {
            await blocks(); // reading the counters resets them
            const walked = countNative(run);
            return walked + await blocks();
        },
        async stop() {
            await session.post('Profiler.stopPreciseCoverage');
            session.disconnect();
        },
    };
}
