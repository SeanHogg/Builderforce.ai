import { describe, expect, it } from 'vitest';
import { z } from './requestBody';
import { ApiKeyPolicyFields, policyOf } from './tenantApiKeyRoutes';

const schema = z.object(ApiKeyPolicyFields);

describe('ApiKeyPolicyFields (camelCase on the wire)', () => {
  it('accepts a valid policy, an empty body, and explicit nulls (clear a field)', () => {
    expect(schema.safeParse({ defaultBaseline: 'anthropic/claude-sonnet-5.5', monthlyBudgetCents: 2_500, rpm: 60 }).success).toBe(true);
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ defaultBaseline: null, monthlyBudgetCents: null, rpm: null }).success).toBe(true);
  });

  it('rejects a baseline that is not a vendor/model id', () => {
    expect(schema.safeParse({ defaultBaseline: 'not a model' }).success).toBe(false);
    expect(schema.safeParse({ defaultBaseline: 'no-slash' }).success).toBe(false);
  });

  it('rejects a budget or rpm that is zero, negative, fractional or over its bound', () => {
    for (const monthlyBudgetCents of [0, -5, 1.5, 100_000_001]) expect(schema.safeParse({ monthlyBudgetCents }).success).toBe(false);
    for (const rpm of [0, -1, 2.5, 1_000_001]) expect(schema.safeParse({ rpm }).success).toBe(false);
    expect(schema.safeParse({ rpm: '60' }).success).toBe(false);
  });
});

describe('policyOf', () => {
  it('regression: carries only the fields the body stated, so a PATCH never wipes an unstated one', () => {
    expect(policyOf({})).toEqual({});
    expect(policyOf({ rpm: 30 })).toEqual({ rpm: 30 });
  });

  it('an explicit null clears, and an empty baseline reads as clear', () => {
    expect(policyOf({ monthlyBudgetCents: null, rpm: null })).toEqual({ monthlyBudgetCents: null, rpm: null });
    expect(policyOf({ defaultBaseline: '' })).toEqual({ defaultBaseline: null });
  });
});
