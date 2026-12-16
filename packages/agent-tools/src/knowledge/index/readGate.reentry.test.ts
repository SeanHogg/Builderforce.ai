/**
 * DEFER-G023 re-entry: a read issued from inside the running write's own async context (a compaction whose embedder reads the
 * index) runs at once instead of waiting on the write it is part of — which would never settle. Each case races a guard
 * timeout, so a regression fails instead of hanging.
 */
import { describe, expect, it, vi } from 'vitest';
import { ReadGate } from './readGate.js';

const GUARD_MS = 1_000;

function withinGuard<T>(p: Promise<T>): Promise<T> {
    return Promise.race([
        p,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`did not settle within ${GUARD_MS} ms`)), GUARD_MS)),
    ]);
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('ReadGate re-entry', () => {
    it('regression: a read from inside a write resolves (no self-deadlock)', async () => {
        const gate = new ReadGate({ onDrainTimeout: vi.fn() });
        const result = gate.write(async () => {
            await tick();
            const seen = await gate.read(async () => { await tick(); return 'live'; });
            return `write saw ${seen}`;
        });
        await expect(withinGuard(result)).resolves.toBe('write saw live');
    });

    it('regression: a re-entrant read sees the write\'s partial state (it runs against the live index)', async () => {
        const gate = new ReadGate({ onDrainTimeout: vi.fn() });
        const index: string[] = [];
        const result = gate.write(async () => {
            index.push('first');
            const mid = await gate.read(() => [...index]);
            index.push('second');
            return mid;
        });
        await expect(withinGuard(result)).resolves.toEqual(['first']);
    });

    it('regression: a write from inside a write rejects with "ReadGate: nested write" and the outer write still completes', async () => {
        const gate = new ReadGate({ onDrainTimeout: vi.fn() });
        let nested: unknown;
        const outer = gate.write(async () => {
            await gate.write(async () => 'never').catch((e: unknown) => { nested = e; });
            return 'outer done';
        });
        await expect(withinGuard(outer)).resolves.toBe('outer done');
        expect(nested).toBeInstanceOf(Error);
        expect((nested as Error).message).toBe('ReadGate: nested write');
        // The gate is open again: a later write and read both run.
        await expect(withinGuard(gate.write(async () => 'next'))).resolves.toBe('next');
        await expect(withinGuard(gate.read(() => 'read'))).resolves.toBe('read');
    });

    it('regression: a read from OUTSIDE the write still waits for it', async () => {
        const gate = new ReadGate({ onDrainTimeout: vi.fn() });
        const order: string[] = [];
        let release!: () => void;
        const write = gate.write(() => new Promise<void>((resolve) => { release = () => { order.push('write done'); resolve(); }; }));
        await tick();
        const read = gate.read(() => { order.push('outside read'); });
        await tick();
        expect(order).toEqual([]);
        release();
        await withinGuard(Promise.all([write, read]));
        expect(order).toEqual(['write done', 'outside read']);
    });

    it('regression: a task the write left behind that reads after the write ends queues behind the next write', async () => {
        const gate = new ReadGate({ onDrainTimeout: vi.fn() });
        let fire!: () => void;
        const fired = new Promise<void>((resolve) => { fire = resolve; });
        let late!: Promise<string>;
        let settled = false;
        // Chained INSIDE the write, so the continuation carries the write's async context — but runs after it ended.
        await gate.write(async () => { late = fired.then(() => gate.read(() => 'late')).then((v) => { settled = true; return v; }); });
        let release!: () => void;
        const next = gate.write(() => new Promise<void>((resolve) => { release = resolve; }));
        await tick();
        fire();
        await tick();
        expect(settled).toBe(false);
        release();
        await withinGuard(next);
        await expect(withinGuard(late)).resolves.toBe('late');
    });
});
