import { describe, expect, it } from 'vitest';
import { bytesPerParam, estimateWeightBytes } from './weightBytes.js';

describe('bytesPerParam', () => {
  it('maps each quantization bucket and defaults an unknown one to q4', () => {
    expect(bytesPerParam('q4')).toBe(0.5);
    expect(bytesPerParam('q5')).toBe(0.625);
    expect(bytesPerParam('q8')).toBe(1);
    expect(bytesPerParam('fp16')).toBe(2);
    expect(bytesPerParam('mystery')).toBe(0.5);
  });

  it('regression: q8_0 counts the scale of each block, 34 bytes for 32 values', () => {
    expect(32 * bytesPerParam('q8_0')).toBe(34);
  });
});

describe('estimateWeightBytes', () => {
  it('scales billions of parameters by the bucket with 20% default headroom', () => {
    expect(estimateWeightBytes(1, 'q8')).toBe(1.2e9);
    expect(estimateWeightBytes(7, 'q4', 1)).toBe(3.5e9);
  });
  it('never applies less than 1x headroom and treats a bad size as zero', () => {
    expect(estimateWeightBytes(1, 'q8', 0.1)).toBe(1e9);
    expect(estimateWeightBytes(Number.NaN, 'q8')).toBe(0);
    expect(estimateWeightBytes(-3, 'q8')).toBe(0);
  });
});
