import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withinMsOrThrow } from './deadline';

describe('withinMsOrThrow', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('resolves with the work when it settles in time', async () => {
    await expect(withinMsOrThrow(Promise.resolve(7), 1000, () => new Error('late'))).resolves.toBe(7);
  });

  it("passes the work's own failure through, not the late error", async () => {
    await expect(withinMsOrThrow(Promise.reject(new Error('boom')), 1000, () => new Error('late'))).rejects.toThrow('boom');
  });

  it('rejects with the late error when the work hangs', async () => {
    const hung = withinMsOrThrow(new Promise<never>(() => undefined), 5000, () => new Error('late'));
    const assertion = expect(hung).rejects.toThrow('late');
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;
  });

  it('ignores a result or failure that arrives after the deadline', async () => {
    let fail!: (error: Error) => void;
    const slow = withinMsOrThrow(new Promise<never>((_, reject) => { fail = reject; }), 100, () => new Error('late'));
    const assertion = expect(slow).rejects.toThrow('late');
    await vi.advanceTimersByTimeAsync(100);
    await assertion;
    fail(new Error('too late')); // no unhandled rejection
  });
});
