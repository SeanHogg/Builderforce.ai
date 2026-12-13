import { describe, expect, it } from 'vitest';
import { finiteNumberOrNull, finiteOrNull, numOrNull } from './numeric';

describe('finiteOrNull', () => {
  it('parses numbers and numeric strings, and rejects null, NaN and non-numeric text', () => {
    expect(finiteOrNull(3.5)).toBe(3.5);
    expect(finiteOrNull('3.5')).toBe(3.5);
    expect(finiteOrNull(null)).toBeNull();
    expect(finiteOrNull(undefined)).toBeNull();
    expect(finiteOrNull('abc')).toBeNull();
    expect(finiteOrNull(Infinity)).toBeNull();
  });

  it('regression: the empty string stays 0 here (the cost-metric reads relied on it) while numOrNull answers null', () => {
    expect(finiteOrNull('')).toBe(0);
    expect(numOrNull('')).toBeNull();
  });

  it('regression: host telemetry ids (number | string | null) keep their meaning after moving to the shared helper', () => {
    expect(finiteOrNull(42)).toBe(42);
    expect(finiteOrNull('42')).toBe(42);
    expect(finiteOrNull(null)).toBeNull();
    expect(finiteOrNull('x')).toBeNull();
  });
});

describe('finiteNumberOrNull', () => {
  it('regression: only a finite number passes; a numeric string is not parsed (priorGrade, prescription reads, xapi score)', () => {
    expect(finiteNumberOrNull(7)).toBe(7);
    expect(finiteNumberOrNull(0)).toBe(0);
    expect(finiteNumberOrNull('7')).toBeNull();
    expect(finiteNumberOrNull(NaN)).toBeNull();
    expect(finiteNumberOrNull(Infinity)).toBeNull();
    expect(finiteNumberOrNull(null)).toBeNull();
    expect(finiteNumberOrNull(undefined)).toBeNull();
  });
});
