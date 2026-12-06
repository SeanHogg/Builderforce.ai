import { describe, it, expect } from 'vitest';
import { exponentialBackoffMs, retryTransient } from './retryTransient';

describe('exponentialBackoffMs', () => {
  it('doubles from the base and honours the cap', () => {
    expect([0, 1, 2, 3].map((a) => exponentialBackoffMs(a, { baseMs: 100 }))).toEqual([100, 200, 400, 800]);
    expect(exponentialBackoffMs(10, { baseMs: 100, capMs: 1000 })).toBe(1000);
  });

  it('clamps negative / non-finite attempts to the base and the exponent to maxExponent', () => {
    expect(exponentialBackoffMs(-3, { baseMs: 50 })).toBe(50);
    expect(exponentialBackoffMs(Number.NaN, { baseMs: 50 })).toBe(50);
    expect(exponentialBackoffMs(99, { baseMs: 1, maxExponent: 4 })).toBe(16);
  });

  it('supports a non-2 factor', () => {
    expect(exponentialBackoffMs(2, { baseMs: 5, factor: 4 })).toBe(80);
  });

  it('regression: the curves of the former hand-rolled formulas are unchanged', () => {
    const HOUR = 3_600_000;
    // outbox retry: 1s base, exponent clamped at 20, capped at 1h
    expect(exponentialBackoffMs(3, { baseMs: 1000, capMs: HOUR, maxExponent: 20 })).toBe(8000);
    expect(exponentialBackoffMs(50, { baseMs: 1000, capMs: HOUR, maxExponent: 20 })).toBe(HOUR);
    // BYO cooldown: 60s -> 120 -> 240 -> 480 -> 900 (cap), strikes are 1-based
    expect([1, 2, 3, 4, 5].map((n) => exponentialBackoffMs(n - 1, { baseMs: 60, capMs: 900 }))).toEqual([60, 120, 240, 480, 900]);
    // mailbox arm: 5m, 10m, 20m ... capped at 6h; attempts 0 reads as the first delay
    const arm = (attempts: number) => exponentialBackoffMs(attempts - 1, { baseMs: 300_000, capMs: 21_600_000, maxExponent: 11 });
    expect([0, 1, 2, 3].map(arm)).toEqual([300_000, 300_000, 600_000, 1_200_000]);
    expect(arm(40)).toBe(21_600_000);
    // agent-workflow refresh: 5min, 20min
    expect([1, 2].map((n) => exponentialBackoffMs(n - 1, { baseMs: 300_000, factor: 4 }))).toEqual([300_000, 1_200_000]);
    // DSR purge: 1h, 2h, 4h ... capped at a week
    const week = 7 * 24 * HOUR;
    expect([1, 2, 3].map((f) => exponentialBackoffMs(f - 1, { baseMs: HOUR, capMs: week }))).toEqual([HOUR, 2 * HOUR, 4 * HOUR]);
    expect(exponentialBackoffMs(30, { baseMs: HOUR, capMs: week })).toBe(week);
  });
});

describe('retryTransient', () => {
  it('retries a transient failure up to `attempts` total, then succeeds', async () => {
    let calls = 0;
    const out = await retryTransient(async () => {
      calls += 1;
      if (calls < 3) throw new Error('busy');
      return 'ok';
    }, () => true, { attempts: 3, baseDelayMs: 1 });
    expect(out).toBe('ok');
    expect(calls).toBe(3);
  });

  it('a non-transient failure propagates on the first attempt', async () => {
    let calls = 0;
    await expect(retryTransient(async () => { calls += 1; throw new Error('real'); }, () => false, { baseDelayMs: 1 })).rejects.toThrow('real');
    expect(calls).toBe(1);
  });

  it('rethrows once the attempts are spent', async () => {
    let calls = 0;
    await expect(retryTransient(async () => { calls += 1; throw new Error('busy'); }, () => true, { attempts: 2, baseDelayMs: 1 })).rejects.toThrow('busy');
    expect(calls).toBe(2);
  });
});
