import { describe, expect, it } from 'vitest';
import { isOperatorFreeRow, textTokenWeightOf, type UsageRowContribution } from './tokenUsage';

const row = (over: Partial<UsageRowContribution> = {}): UsageRowContribution => ({
  llmProduct: 'builderforceLLM', totalTokens: 60_000, cacheReadTokens: 0, cacheCreationTokens: 0,
  byo: false, surface: 'web', ...over,
});

/** A Free-plan Brain turn on a FREE-tier pool model: ~55k prompt + an 8k reply, priced at a known 0. */
const freePoolTurn = row({ costUsdMillicents: 0, costSource: 'estimated' });

describe('the daily token cap counts operator spend only', () => {
  it('regression: free-pool tokens do not use up the Free daily token cap', () => {
    expect(isOperatorFreeRow(freePoolTurn)).toBe(true);
    expect(textTokenWeightOf(freePoolTurn)).toBe(0);
    // Even far past the Free plan's 10,000/day — a $0 turn never blocks the next one.
    expect(textTokenWeightOf({ ...freePoolTurn, totalTokens: 1_000_000 })).toBe(0);
    // A zero the vendor billed is as known as an estimated one.
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: 'billed' }))).toBe(0);
  });

  it('regression: operator-paid tokens still count', () => {
    expect(textTokenWeightOf(row({ costUsdMillicents: 42, costSource: 'estimated' }))).toBe(60_000);
    // The funded paid-overflow / premium paths count even when the recorded cost is 0.
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: 'estimated', paidOverflow: true }))).toBe(60_000);
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: 'estimated', premium: true }))).toBe(60_000);
  });

  it('an unknown cost counts — a 0 that is "unpriced" or unrecorded is not proof of free', () => {
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: 'unpriced' }))).toBe(60_000);
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: null }))).toBe(60_000);
    expect(textTokenWeightOf(row())).toBe(60_000);
  });

  it('a BYO row is decided by the BYO rule, not this one (cloud BYO still counts)', () => {
    expect(isOperatorFreeRow(row({ byo: true, costUsdMillicents: 0, costSource: 'estimated' }))).toBe(false);
    expect(textTokenWeightOf(row({ byo: true, surface: 'cloud', costUsdMillicents: 0 }))).toBe(60_000);
  });
});
