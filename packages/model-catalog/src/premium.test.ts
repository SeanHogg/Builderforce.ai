import { describe, expect, it } from 'vitest';
import { isPremiumModelSelection } from './premium.js';
import { PREMIUM_CASES } from './premium.cases.js';

describe('isPremiumModelSelection', () => {
  it.each(PREMIUM_CASES)('$label: $id -> $premium', ({ id, routedByOpenRouter, inPlanPool, premium }) => {
    expect(isPremiumModelSelection({ id, routedByOpenRouter, inPlanPool })).toBe(premium);
  });

  it('treats a missing or blank pin as nothing selected', () => {
    for (const id of [undefined, null, '   ']) {
      expect(isPremiumModelSelection({ id, routedByOpenRouter: true, inPlanPool: false })).toBe(false);
    }
  });

  it('trims the id before testing it', () => {
    expect(isPremiumModelSelection({ id: '  meta/llama:free  ', routedByOpenRouter: true, inPlanPool: false })).toBe(false);
    expect(isPremiumModelSelection({ id: '  openai/o1-pro  ', routedByOpenRouter: true, inPlanPool: false })).toBe(true);
  });
});
