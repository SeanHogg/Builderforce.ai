import { describe, expect, it } from 'vitest';
import { clamp, clamp01, clampScore, clampScoreRounded } from './index.js';

describe('clamp', () => {
  it('returns the value when inside the band', () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });
  it('returns the bounds inclusively', () => {
    expect(clamp(0, 0, 10)).toBe(0);
    expect(clamp(10, 0, 10)).toBe(10);
  });
  it('raises a value below min to min and lowers a value above max to max', () => {
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(99, 0, 10)).toBe(10);
  });
  it('handles negative bands', () => {
    expect(clamp(-50, -10, -1)).toBe(-10);
    expect(clamp(5, -10, -1)).toBe(-1);
  });
  it('never exceeds max when min > max (Math.min is applied last)', () => {
    expect(clamp(5, 10, 2)).toBe(2);
    expect(clamp(100, 10, 2)).toBe(2);
  });
  it('passes Infinity through to the bounds', () => {
    expect(clamp(Infinity, 0, 10)).toBe(10);
    expect(clamp(-Infinity, 0, 10)).toBe(0);
  });
  it('propagates NaN (clamp itself does not sanitise)', () => {
    expect(clamp(NaN, 0, 10)).toBeNaN();
  });
});

describe('clampScore', () => {
  it('keeps 0..100 values unchanged, fractions included', () => {
    expect(clampScore(0)).toBe(0);
    expect(clampScore(42.5)).toBe(42.5);
    expect(clampScore(100)).toBe(100);
  });
  it('clamps outside the band', () => {
    expect(clampScore(-1)).toBe(0);
    expect(clampScore(100.01)).toBe(100);
    expect(clampScore(Infinity)).toBe(100);
    expect(clampScore(-Infinity)).toBe(0);
  });
});

describe('clamp01', () => {
  it('keeps unit-interval values', () => {
    expect(clamp01(0)).toBe(0);
    expect(clamp01(0.25)).toBe(0.25);
    expect(clamp01(1)).toBe(1);
  });
  it('clamps outside the unit interval', () => {
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(1.5)).toBe(1);
  });
  it('treats non-finite input as 0 (no signal), even +Infinity', () => {
    expect(clamp01(NaN)).toBe(0);
    expect(clamp01(Infinity)).toBe(0);
    expect(clamp01(-Infinity)).toBe(0);
  });
});

describe('clampScoreRounded', () => {
  it('rounds then clamps', () => {
    expect(clampScoreRounded(49.4)).toBe(49);
    expect(clampScoreRounded(49.5)).toBe(50);
    expect(clampScoreRounded(99.6)).toBe(100);
    expect(clampScoreRounded(100.4)).toBe(100);
    expect(clampScoreRounded(-0.4)).toBe(0);
    expect(clampScoreRounded(-20)).toBe(0);
    expect(clampScoreRounded(250)).toBe(100);
  });
  it('propagates NaN', () => {
    expect(clampScoreRounded(NaN)).toBeNaN();
  });
});

describe('regression: score helpers agree on the band', () => {
  it('clampScore(n) === clamp(n, 0, 100) for a sweep', () => {
    for (const n of [-1000, -1, 0, 1, 50, 99, 100, 101, 1000]) {
      expect(clampScore(n)).toBe(clamp(n, 0, 100));
    }
  });
});
