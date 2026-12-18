import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStrictlyIncreasingClock } from './strictlyIncreasingClock';

describe('createStrictlyIncreasingClock', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('reads the wall clock when it has advanced', () => {
    let t = 1_000;
    const next = createStrictlyIncreasingClock(() => t);
    expect(next()).toBe(1_000);
    t = 1_050;
    expect(next()).toBe(1_050);
  });

  it('regression: two readings in one millisecond are distinct, one millisecond apart', () => {
    const next = createStrictlyIncreasingClock(() => 5_000);
    expect([next(), next(), next()]).toEqual([5_000, 5_001, 5_002]);
  });

  it('never goes backwards when the wall clock does', () => {
    let t = 9_000;
    const next = createStrictlyIncreasingClock(() => t);
    expect(next()).toBe(9_000);
    t = 8_000;
    expect(next()).toBe(9_001);
  });

  it('keeps one sequence per clock', () => {
    const a = createStrictlyIncreasingClock(() => 7_000);
    const b = createStrictlyIncreasingClock(() => 7_000);
    expect(a()).toBe(7_000);
    expect(a()).toBe(7_001);
    expect(b()).toBe(7_000);
  });

  it('defaults to Date.now read at call time, so a stubbed clock is honoured', () => {
    const next = createStrictlyIncreasingClock();
    vi.spyOn(Date, 'now').mockReturnValue(42_000);
    expect(next()).toBe(42_000);
    expect(next()).toBe(42_001);
  });

  it('a one-millisecond bump survives a round-trip through Date', () => {
    const next = createStrictlyIncreasingClock(() => 1_700_000_000_123);
    const first = new Date(next());
    const second = new Date(next());
    expect(new Date(second.toISOString()).getTime() - new Date(first.toISOString()).getTime()).toBe(1);
  });
});
