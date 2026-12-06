import { describe, expect, it } from 'vitest';
import { apiOutcomeOfStatus } from './apiCallPricing';
import { billedCostMillicents, costSourceOf } from '../llm/usageCostSource';

describe('apiOutcomeOfStatus', () => {
  it('regression: 2xx is ok, caller 4xx pays the fee, vendor 5xx / timeout / 429 are failed and free', () => {
    expect(apiOutcomeOfStatus(200)).toBe('ok');
    for (const s of [400, 404, 413, 422]) expect(apiOutcomeOfStatus(s)).toBe('caller_error');
    for (const s of [429, 500, 502, 504]) expect(apiOutcomeOfStatus(s)).toBe('failed');
  });
});

describe('billed cost capture', () => {
  it('converts the vendor USD figure to millicents; none for BYO or missing', () => {
    expect(billedCostMillicents({ billedCostUsd: 0.0001 }, false)).toBe(10);
    expect(billedCostMillicents({ billedCostUsd: 0.0001 }, true)).toBeNull();
    expect(billedCostMillicents({}, false)).toBeNull();
    expect(billedCostMillicents({ billedCostUsd: -1 }, false)).toBeNull();
  });

  it('regression: a vendor-billed row is stamped billed, not estimated', () => {
    expect(costSourceOf({ model: 'openai/gpt-4.1' }, true, true)).toBe('billed');
    expect(costSourceOf({ model: 'openai/gpt-4.1' }, true)).toBe('estimated');
  });
});
