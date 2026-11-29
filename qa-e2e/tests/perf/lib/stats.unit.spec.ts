import { expect, test } from '@playwright/test';
import { median, percentile, round, summarize } from './stats';

test('median of an odd and an even sample set', () => {
  expect(median([5, 1, 3])).toBe(3);
  expect(median([4, 1, 3, 2])).toBe(2.5);
  expect(median([7])).toBe(7);
});

test('percentile interpolates between ranks and handles the ends', () => {
  expect(percentile([10, 20, 30, 40, 50], 0)).toBe(10);
  expect(percentile([10, 20, 30, 40, 50], 100)).toBe(50);
  expect(percentile([10, 20, 30, 40, 50], 95)).toBeCloseTo(48, 10);
  expect(percentile([1, 2], 50)).toBe(1.5);
});

test('percentile does not mutate its input', () => {
  const values = [3, 1, 2];
  percentile(values, 50);
  expect(values).toEqual([3, 1, 2]);
});

test('percentile and median refuse no samples and an out-of-range p', () => {
  expect(() => median([])).toThrow('no samples');
  expect(() => percentile([1], 101)).toThrow('outside');
  expect(() => percentile([1], -1)).toThrow('outside');
});

test('summarize reports n, median, min and max', () => {
  expect(summarize([9, 3, 6])).toEqual({ n: 3, median: 6, min: 3, max: 9 });
});

test('round keeps the requested decimals', () => {
  expect(round(1.23456, 2)).toBe(1.23);
  expect(round(1234.56)).toBe(1234.6);
});
