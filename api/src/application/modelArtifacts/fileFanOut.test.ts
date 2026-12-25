import { describe, expect, it } from 'vitest';
import { FILE_FAN_OUT, fanOutFiles } from './fileFanOut';

const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('fanOutFiles', () => {
  it('answers in file order with at most FILE_FAN_OUT calls in flight', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await fanOutFiles(Array.from({ length: 64 }, (_, i) => i), async (i) => {
      peak = Math.max(peak, ++inFlight);
      await turn();
      inFlight -= 1;
      return i * 2;
    });
    expect(peak).toBe(FILE_FAN_OUT);
    expect(out).toEqual(Array.from({ length: 64 }, (_, i) => i * 2));
  });

  it('regression: throws the first failure only after every call in flight settled, and starts no more', async () => {
    const settled: number[] = [];
    let started = 0;
    const run = fanOutFiles(Array.from({ length: 64 }, (_, i) => i), async (i) => {
      started += 1;
      if (i === 0) throw new Error('first');
      await turn();
      await turn();
      settled.push(i);
    });
    await expect(run).rejects.toThrow('first');
    // What was already written is known to the caller's compensation; nothing lands after it.
    expect(settled).toHaveLength(started - 1);
    expect(started).toBe(FILE_FAN_OUT);
  });
});
