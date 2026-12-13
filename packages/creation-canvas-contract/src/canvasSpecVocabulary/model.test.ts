import { describe, expect, it } from 'vitest';
import { COMMON_SPEC_FIELDS } from './common.js';
import { MODEL_SPEC_FLAGS } from './model.js';

describe('MODEL_SPEC_FLAGS', () => {
  it('regression: every number computed from the rate card is computed, never authorable', () => {
    const llm = MODEL_SPEC_FLAGS.llm;
    for (const name of ['costPerRequest', 'projectedMonthlyCost', 'monthlyTokens', 'outputShare']) expect(llm[name]).toEqual({ computed: true });
  });

  it('regression: the rate card, volume and latency stay authored', () => {
    const llm = MODEL_SPEC_FLAGS.llm;
    for (const name of ['model', 'costPerMillionInput', 'costPerMillionOutput', 'tokensPerRequestIn', 'monthlyRequests', 'cacheHitRate', 'latencyP95Ms']) {
      expect(llm[name]).toEqual({});
    }
    expect(llm.summary).toBe(COMMON_SPEC_FIELDS.summary);
  });
});
