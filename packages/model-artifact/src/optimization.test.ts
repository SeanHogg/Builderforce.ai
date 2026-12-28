import { expect, it } from 'vitest';
import { optimizationVerdict } from './optimization';

const control = { rougeL: 0.5, loadMs: 20, peakBytes: 100, latencyMs: 10, tokensPerSec: 30 };
const candidate = { ...control, rougeL: 0.6 };
const comparison = { baseline: control, retrieval: control, candidate, evalRows: 30 };

it('requires a strict gain over both controls, no resource loss and at least 30 rows', () => {
  expect(optimizationVerdict(comparison)).toBe('review');
  expect(optimizationVerdict({ ...comparison, evalRows: 29 })).toBe('insufficient');
  for (const arm of ['baseline', 'retrieval'] as const) {
    expect(optimizationVerdict({ ...comparison, [arm]: candidate, evalRows: 1 })).toBe('qualityDrop');
    for (const better of [{ peakBytes: 99 }, { loadMs: 19 }, { latencyMs: 9 }, { tokensPerSec: 31 }]) {
      expect(optimizationVerdict({ ...comparison, [arm]: { ...control, ...better }, evalRows: 1 })).toBe('tradeoff');
    }
  }
});
