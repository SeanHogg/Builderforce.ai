import { describe, expect, it, vi } from 'vitest';
import { consumeSteps, consumeStepsAsync } from './consumeSteps.js';
import { encodeJournalBody, JOURNAL_DELTA_MAGIC } from './journalCodec.js';
import { readJournalTail, readJournalTailAsync } from './journalReplay.js';

describe('cooperative journal tail reads', () => {
  it('consumes the same result synchronously and in slices, including an empty traversal', async () => {
    function* steps(count: number) {
      for (let i = 0; i < count; i++) yield;
      return count;
    }
    for (const count of [0, 3]) {
      const pause = vi.fn(async () => undefined);
      expect(await consumeStepsAsync(steps(count), pause)).toBe(consumeSteps(steps(count)));
      expect(pause).toHaveBeenCalledTimes(count);
    }
  });

  it('regression: a tail gives the host a chance to yield after each complete delta', async () => {
    const encoder = new TextEncoder();
    const frame = encodeJournalBody(JOURNAL_DELTA_MAGIC, encoder.encode('{"nextSequence":17}'));
    const bytes = new Uint8Array(frame.length * 2 + 2);
    bytes.set(frame);
    bytes.set(frame, frame.length);
    bytes.set(frame.subarray(0, 2), frame.length * 2);
    const pause = vi.fn(async () => undefined);
    const tail = await readJournalTailAsync(bytes, pause);
    expect(tail).toEqual(readJournalTail(bytes));
    expect(tail.deltas).toHaveLength(2);
    expect(tail.consumedBytes).toBe(frame.length * 2);
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it('regression: a complete checksummed frame containing invalid JSON is damage, including at EOF', async () => {
    const bad = encodeJournalBody(JOURNAL_DELTA_MAGIC, new TextEncoder().encode('!'));
    expect((await readJournalTailAsync(bad, async () => undefined)).damaged).toBe(true);
    expect(readJournalTail(bad).consumedBytes).toBe(0);
  });
});
