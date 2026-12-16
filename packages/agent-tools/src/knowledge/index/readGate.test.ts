import { describe, expect, it } from 'vitest';
import { READ_DRAIN_TIMEOUT_MS, ReadGate, type GateTimer, type ReadGateOptions } from './readGate.js';

/** A promise the test settles by hand. */
function deferred<T = void>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

const lap = () => new Promise<void>((resolve) => setImmediate(resolve));

/** A timer the test fires by hand; records each start and cancel. */
function manualTimer() {
    const started: number[] = [];
    let pending: (() => void) | undefined;
    let cancels = 0;
    const timer: GateTimer = (fire, ms) => {
        started.push(ms);
        pending = fire;
        return () => { cancels++; pending = undefined; };
    };
    return {
        timer, started,
        get cancels() { return cancels; },
        fire() {
            const f = pending;
            pending = undefined;
            f?.();
        },
    };
}

function gateWith(over: Partial<ReadGateOptions> = {}) {
    const errors: Error[] = [];
    const gate = new ReadGate({ onDrainTimeout: (e) => errors.push(e), ...over });
    return { gate, errors };
}

describe('ReadGate', () => {
    it('a read with no write in progress runs at once and counts itself in flight until it settles', async () => {
        const { gate } = gateWith();
        const d = deferred<number>();
        const read = gate.read(() => d.promise);
        await lap();
        expect(gate.reading).toBe(1);
        d.resolve(7);
        expect(await read).toBe(7);
        expect(gate.reading).toBe(0);
    });

    it('a read issued during a write waits for the write to finish', async () => {
        const { gate } = gateWith();
        const events: string[] = [];
        const w = deferred();
        const write = gate.write(async () => { events.push('write:start'); await w.promise; events.push('write:end'); });
        const read = gate.read(() => { events.push('read'); });
        await lap();
        expect(events).toEqual(['write:start']);
        w.resolve();
        await Promise.all([write, read]);
        expect(events).toEqual(['write:start', 'write:end', 'read']);
    });

    it('regression: a write waits for the reads already in flight before its work starts, and cancels its drain timer once they settle', async () => {
        const t = manualTimer();
        const { gate, errors } = gateWith({ timer: t.timer });
        const events: string[] = [];
        const r = deferred();
        const read = gate.read(async () => { events.push('read:start'); await r.promise; events.push('read:end'); });
        await lap();
        const write = gate.write(async () => { events.push('write'); });
        await lap();
        expect(events).toEqual(['read:start']);
        expect(t.started).toEqual([READ_DRAIN_TIMEOUT_MS]);
        r.resolve();
        await Promise.all([read, write]);
        expect(events).toEqual(['read:start', 'read:end', 'write']);
        expect(t.cancels).toBe(1);
        expect(errors).toEqual([]);
    });

    it('reads arriving while a write drains queue behind it: the writer is not starved', async () => {
        const { gate } = gateWith();
        const events: string[] = [];
        const r = deferred();
        const first = gate.read(async () => { await r.promise; events.push('first'); });
        await lap();
        const write = gate.write(async () => { events.push('write'); });
        const late = gate.read(() => { events.push('late'); });
        await lap();
        expect(events).toEqual([]);
        r.resolve();
        await Promise.all([first, write, late]);
        expect(events).toEqual(['first', 'write', 'late']);
    });

    it('regression: a read that never settles holds a write only until the drain timeout; the timeout is reported and the stuck read no longer holds later writes', async () => {
        const t = manualTimer();
        const { gate, errors } = gateWith({ timer: t.timer, drainTimeoutMs: 500 });
        const events: string[] = [];
        void gate.read(() => new Promise<never>(() => {}));
        await lap();
        const write = gate.write(async () => { events.push('write'); });
        await lap();
        expect(events).toEqual([]);
        expect(t.started).toEqual([500]);

        t.fire();
        await write;
        expect(events).toEqual(['write']);
        expect(errors).toHaveLength(1);
        expect(errors[0]!.message).toMatch(/1 read\(s\) still running after 500 ms; the write proceeds/);
        expect(gate.reading).toBe(0);

        // The abandoned read is not counted: the next write starts no timer and runs at once.
        await gate.write(async () => { events.push('next'); });
        expect(events).toEqual(['write', 'next']);
        expect(t.started).toHaveLength(1);
    });

    it('an abandoned read that settles late does not unbalance the count of reads started after the timeout', async () => {
        const t = manualTimer();
        const { gate } = gateWith({ timer: t.timer });
        const stuck = deferred();
        const old = gate.read(() => stuck.promise);
        await lap();
        const write = gate.write(async () => {});
        await lap();
        t.fire();
        await write;
        const fresh = deferred();
        const current = gate.read(() => fresh.promise);
        await lap();
        expect(gate.reading).toBe(1);
        stuck.resolve();
        await old;
        expect(gate.reading).toBe(1);
        fresh.resolve();
        await current;
        expect(gate.reading).toBe(0);
    });

    it('regression: overlapping writes queue — the second starts only after the first finishes, and reads wait for both', async () => {
        const { gate } = gateWith();
        const events: string[] = [];
        const first = deferred();
        const a = gate.write(async () => { events.push('a:start'); await first.promise; events.push('a:end'); });
        const b = gate.write(async () => { events.push('b'); });
        const read = gate.read(() => { events.push('read'); });
        await lap();
        expect(events).toEqual(['a:start']);
        first.resolve();
        await Promise.all([a, b, read]);
        expect(events).toEqual(['a:start', 'a:end', 'b', 'read']);
    });

    it('a failed write propagates its error, does not stop the write queued behind it, and reopens the gate', async () => {
        const { gate } = gateWith();
        const failed = gate.write(async () => { throw new Error('engine down'); });
        const next = gate.write(async () => 'next');
        await expect(failed).rejects.toThrow('engine down');
        expect(await next).toBe('next');
        expect(await gate.read(() => 'open')).toBe('open');
    });

    it('a failed read propagates its error and leaves the in-flight count balanced, so a write is not held by it', async () => {
        const { gate } = gateWith();
        await expect(gate.read(async () => { throw new Error('read failed'); })).rejects.toThrow('read failed');
        expect(gate.reading).toBe(0);
        expect(await gate.write(async () => 'written')).toBe('written');
    });
});
