import { describe, expect, it } from 'vitest';
import { apiKeyPolicyOf } from './apiKeyPolicy';

describe('apiKeyPolicyOf', () => {
  it('regression: a hand-made key (no client) is an API key carrying its policy', () => {
    expect(apiKeyPolicyOf({ id: 'k', defaultBaseline: ' openai/gpt-4.1 ', monthlyBudgetCents: 5_000, rpm: 120 }))
      .toEqual({ keyId: 'k', defaultBaseline: 'openai/gpt-4.1', monthlyBudgetCents: 5_000, rpm: 120 });
  });

  it('regression: a device-sign-in key (client set) is an editor credential, not an API key', () => {
    expect(apiKeyPolicyOf({ id: 'k', client: 'vscode' })).toBeNull();
    expect(apiKeyPolicyOf({ id: 'k', client: 'synapse', rpm: 10 })).toBeNull();
  });

  it('unset, zero, negative and non-finite limits read as no limit', () => {
    expect(apiKeyPolicyOf({ id: 'k' })).toEqual({ keyId: 'k', defaultBaseline: null, monthlyBudgetCents: null, rpm: null });
    expect(apiKeyPolicyOf({ id: 'k', monthlyBudgetCents: 0, rpm: -1, defaultBaseline: '  ' }))
      .toEqual({ keyId: 'k', defaultBaseline: null, monthlyBudgetCents: null, rpm: null });
    expect(apiKeyPolicyOf({ id: 'k', rpm: Number.NaN })?.rpm).toBeNull();
    expect(apiKeyPolicyOf({ id: 'k', rpm: 7.9 })?.rpm).toBe(7);
  });
});
