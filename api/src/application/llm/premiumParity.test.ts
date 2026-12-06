import { describe, expect, it } from 'vitest';
import { isPremiumModelSelection as sharedRule } from '@builderforce/model-catalog';
import { PREMIUM_CASES } from '@builderforce/model-catalog/premium-cases';
import { PRO_MODEL_POOL } from './modelPool';
import { isPremiumModelSelection } from './LlmProxyService';

/**
 * The browser picker (`frontend/src/lib/modelCatalog.ts`) and the gateway gate read ONE rule,
 * `@builderforce/model-catalog`'s `isPremiumModelSelection`. This iterates the SAME fixture
 * (`premium.cases.ts`) the browser's test does; the Worker derives its facts from
 * `vendorForModel` + the plan pool, so a row marked "in the plan pool" runs against a real
 * pool id.
 */
const PRO_POOL_ID = PRO_MODEL_POOL.find((m) => !m.endsWith(':free'))!;

describe('regression: server and client agree on isPremiumModelSelection', () => {
  it.each(PREMIUM_CASES)('$label: $id -> $premium', ({ id, inPlanPool, premium }) => {
    expect(isPremiumModelSelection(inPlanPool ? PRO_POOL_ID : id, 'pro')).toBe(premium);
  });

  it('the Worker wrapper is the shared rule bound to its own facts, not a second rule', () => {
    expect(sharedRule({ id: 'openai/o1-pro', routedByOpenRouter: true, inPlanPool: false })).toBe(isPremiumModelSelection('openai/o1-pro', 'pro'));
    expect(sharedRule({ id: PRO_POOL_ID, routedByOpenRouter: true, inPlanPool: true })).toBe(isPremiumModelSelection(PRO_POOL_ID, 'pro'));
  });
});
