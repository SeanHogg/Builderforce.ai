import { describe, expect, it } from 'vitest';
import { pinsPaidModel } from './paidPin';
import { SUPERSEDED_MODEL_IDS, canonicalModelId } from '../llm/modelPoolComposition';
import { isRoutableModel, tierForModel } from '../llm/vendors';

const facts = { premiumSelected: false, pinnedByoModel: false };

describe('pinsPaidModel', () => {
  it('regression: a retired paid id is a paid pin — the gateway serves it the paid successor', () => {
    // 784072a71 retired `anthropic/claude-sonnet-5.5` into a `supersedes` alias of 5.6. Judged on the raw id it was
    // unroutable, so the credit gate let a zero-credit workspace pin it and be served the PREMIUM successor.
    expect(canonicalModelId('anthropic/claude-sonnet-5.5')).toBe('anthropic/claude-sonnet-5.6');
    expect(pinsPaidModel('anthropic/claude-sonnet-5.5', facts)).toBe(true);
  });

  it('regression: every superseded id answers as its live successor does', () => {
    for (const old of Object.keys(SUPERSEDED_MODEL_IDS)) {
      const live = canonicalModelId(old);
      const paid = isRoutableModel(live) && tierForModel(live) !== 'FREE';
      expect(pinsPaidModel(old, facts), `${old} → ${live}`).toBe(paid);
    }
  });

  it('a retired free id stays free, and a BYO pin is never a paid pin', () => {
    expect(pinsPaidModel('google/gemma-3-27b-it:free', facts)).toBe(false);
    expect(pinsPaidModel('anthropic/claude-sonnet-5.5', { premiumSelected: false, pinnedByoModel: true })).toBe(false);
  });
});
