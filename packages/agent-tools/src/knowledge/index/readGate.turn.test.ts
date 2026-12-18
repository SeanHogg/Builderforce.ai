/**
 * MEM-09 round 6: a write that drained reads gives their callers one event-loop turn before its work starts (`readGate.ts`,
 * `nextTurn`); a write with no read in flight does not wait that turn.
 */

import { describe, expect, it } from 'vitest';
import { ReadGate } from './readGate.js';

const gate = (): ReadGate => new ReadGate({ onDrainTimeout: () => {} });

/** Resolves after `n` microtasks. */
async function microtasks(n: number): Promise<void> {
    for (let i = 0; i < n; i++) await Promise.resolve();
}

describe('ReadGate — the turn after a drain', () => {
    it('regression: a write queued behind an in-flight read starts only after the read\'s caller has resumed and run its continuation', async () => {
        const g = gate();
        const order: string[] = [];
        let finishRead!: () => void;
        const readWork = new Promise<void>((resolve) => { finishRead = resolve; });

        const reader = (async () => {
            await g.read(() => readWork);
            // The caller's continuation, a few microtasks after the read's work settles (an ungated synchronous read here).
            await microtasks(5);
            order.push('reader continuation');
        })();
        await microtasks(2);
        expect(g.reading).toBe(1);

        const writer = g.write(async () => { order.push('write work'); });
        await microtasks(2);
        finishRead();
        await Promise.all([reader, writer]);
        expect(order).toEqual(['reader continuation', 'write work']);
    });

    it('a write with no read in flight runs within microtasks: it does not wait an event-loop turn', async () => {
        const g = gate();
        let ran = false;
        const writer = g.write(async () => { ran = true; });
        await microtasks(10);
        expect(ran).toBe(true);
        await writer;
    });
});
