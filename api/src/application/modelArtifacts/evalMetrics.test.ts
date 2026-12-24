import { describe, expect, it } from 'vitest';
import { evalTokens, exactMatch, lcsLength, meanOf, percentile, rougeL } from './evalMetrics';

describe('evalTokens', () => {
  it('lowercases and keeps letter/digit runs in any script', () => {
    expect(evalTokens('Refunds, in 14 days!')).toEqual(['refunds', 'in', '14', 'days']);
    expect(evalTokens('Élan café')).toEqual(['élan', 'café']);
    expect(evalTokens('   ')).toEqual([]);
  });
});

describe('exactMatch', () => {
  it('ignores case and whitespace runs, nothing else', () => {
    expect(exactMatch('  The  answer ', 'the answer')).toBe(1);
    expect(exactMatch('the answer.', 'the answer')).toBe(0);
  });
});

describe('lcsLength', () => {
  it('finds the longest common subsequence', () => {
    expect(lcsLength(['a', 'b', 'c', 'd'], ['a', 'c', 'd'])).toBe(3);
    expect(lcsLength(['a', 'b'], ['c'])).toBe(0);
    expect(lcsLength([], ['a'])).toBe(0);
  });
});

describe('rougeL', () => {
  it('is 1 for identical text and 0 for disjoint text', () => {
    expect(rougeL('the cat sat', 'the cat sat')).toBe(1);
    expect(rougeL('dog', 'the cat sat')).toBe(0);
  });

  it('is the F1 of LCS precision and recall', () => {
    // output: "the cat sat on the mat" (6), expected: "the cat on the mat" (5), LCS = 5
    const p = 5 / 6;
    const r = 5 / 5;
    expect(rougeL('the cat sat on the mat', 'the cat on the mat')).toBeCloseTo((2 * p * r) / (p + r), 10);
  });

  it('handles empty sides without dividing by zero', () => {
    expect(rougeL('', '')).toBe(1);
    expect(rougeL('', 'x')).toBe(0);
    expect(rougeL('x', '')).toBe(0);
  });
});

describe('percentile / meanOf', () => {
  it('uses the nearest rank', () => {
    const xs = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(percentile(xs, 50)).toBe(50);
    expect(percentile(xs, 95)).toBe(100);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 50)).toBe(0);
  });

  it('means an empty list as 0', () => {
    expect(meanOf([])).toBe(0);
    expect(meanOf([1, 2, 3])).toBe(2);
  });
});
