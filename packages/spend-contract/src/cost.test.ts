import { describe, expect, it } from 'vitest';
import {
  MILLICENTS_PER_CENT,
  MILLICENTS_PER_USD,
  centsToDecimalString,
  computeCostMillicents,
  millicentsToCents,
  millicentsToUsd,
  millicentsToUsdInput,
  millicentsToUsdString,
  usdToMillicents,
} from './cost.js';

describe('money helpers', () => {
  it('declares the unit factors', () => {
    expect(MILLICENTS_PER_USD).toBe(100_000);
    expect(MILLICENTS_PER_CENT).toBe(1_000);
  });

  it('usdToMillicents rounds to whole millicents and treats nullish as 0', () => {
    expect(usdToMillicents(5)).toBe(500_000);
    expect(usdToMillicents(0.000004)).toBe(0);
    expect(usdToMillicents(null)).toBe(0);
  });

  it('millicentsToUsd round-trips usdToMillicents', () => {
    expect(millicentsToUsd(usdToMillicents(12.34))).toBeCloseTo(12.34, 5);
    expect(millicentsToUsd(undefined)).toBe(0);
  });

  it('millicentsToCents supports round, ceil and floor', () => {
    expect(millicentsToCents(1_500)).toBe(2);
    expect(millicentsToCents(1_001, 'ceil')).toBe(2);
    expect(millicentsToCents(1_999, 'floor')).toBe(1);
    expect(millicentsToCents(null)).toBe(0);
  });

  it('formats millicents and cents as decimal strings', () => {
    expect(millicentsToUsdString(125_000)).toBe('1.25');
    expect(millicentsToUsdString(null)).toBe('0.00');
    expect(millicentsToUsdInput(500_000)).toBe('5');
    expect(millicentsToUsdInput(525_000)).toBe('5.25');
    expect(centsToDecimalString(1234)).toBe('12.34');
    expect(centsToDecimalString(undefined)).toBe('0.00');
  });

  it('regression: computeCostMillicents still prices through usdToMillicents', () => {
    expect(computeCostMillicents({ prompt: 0.000001, completion: 0.000002 }, {
      promptTokens: 1000, completionTokens: 500, totalTokens: 1500,
    })).toBe(usdToMillicents(1000 * 0.000001 + 500 * 0.000002));
  });
});
