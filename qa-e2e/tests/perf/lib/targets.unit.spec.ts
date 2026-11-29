import { expect, test } from '@playwright/test';
import { INFERENCE_TARGETS, describeTarget, evaluateTarget, isOneBClass, targetFor } from './targets';

const ttft = targetFor('timeToFirstTokenMs')!;
const decode = targetFor('decodeTokensPerSecond')!;

test('the inference targets are the roadmap ones', () => {
  expect(INFERENCE_TARGETS.map((t) => [t.metric, t.comparator, t.threshold])).toEqual([
    ['timeToFirstTokenMs', 'lt', 5000],
    ['decodeTokensPerSecond', 'gte', 5],
  ]);
});

test('time to first token passes strictly under 5 s', () => {
  expect(evaluateTarget(ttft, 4999)).toBe('pass');
  expect(evaluateTarget(ttft, 5000)).toBe('fail');
});

test('decode passes at exactly 5 tok/s and above', () => {
  expect(evaluateTarget(decode, 5)).toBe('pass');
  expect(evaluateTarget(decode, 4.99)).toBe('fail');
});

test('a non-finite value fails rather than passing by accident', () => {
  expect(evaluateTarget(ttft, Number.NaN)).toBe('fail');
  expect(evaluateTarget(decode, Number.POSITIVE_INFINITY)).toBe('fail');
});

test('targetFor finds by metric and is undefined for an unjudged one', () => {
  expect(targetFor('peakJsHeapMB')).toBeUndefined();
});

test('describeTarget prints the comparator', () => {
  expect(describeTarget(ttft)).toBe('< 5000 ms');
  expect(describeTarget(decode)).toBe('>= 5 tok/s');
});

test('~1B class is 0.7B to 1.6B parameters', () => {
  expect(isOneBClass(1.2e9)).toBe(true);
  expect(isOneBClass(0.5e9)).toBe(false);
  expect(isOneBClass(3e9)).toBe(false);
});
