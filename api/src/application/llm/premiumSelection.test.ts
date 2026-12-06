import { describe, it, expect } from 'vitest';
import {
  isPremiumModelSelection,
  modelPoolForPlan,
  pickCloudModel,
  FREE_MODEL_POOL,
} from './LlmProxyService';

/**
 * PREMIUM selection = an explicit pin on a PAID OpenRouter model the plan's own pool
 * does NOT already route. It is what triggers both the card gate and the flat 1¢
 * surcharge, so the classification has to be exact in both directions: over-classifying
 * surcharges a model the tenant already pays for via their plan; under-classifying gives
 * away the metered long tail for free.
 */
describe('isPremiumModelSelection', () => {
  it('classifies an off-pool paid OpenRouter model as premium', () => {
    // A real OpenRouter `<org>/<slug>` id we do NOT curate — resolves to the OpenRouter
    // vendor by default and is absent from every plan pool.
    expect(isPremiumModelSelection('openai/o1-pro', 'pro')).toBe(true);
  });

  it('does NOT classify a model the paid plan pool already routes', () => {
    const inPool = modelPoolForPlan('pro').find((m) => m.includes('/'));
    expect(inPool).toBeDefined();
    expect(isPremiumModelSelection(inPool!, 'pro')).toBe(false);
  });

  it('does NOT classify a free OpenRouter model, even off-pool', () => {
    expect(isPremiumModelSelection('some-vendor/some-model:free', 'pro')).toBe(false);
  });

  it('does NOT classify free-pool models', () => {
    for (const m of FREE_MODEL_POOL.slice(0, 5)) {
      expect(isPremiumModelSelection(m, 'free')).toBe(false);
    }
  });

  it('does NOT classify non-OpenRouter vendors (Cloudflare / direct BYO / Evermind)', () => {
    expect(isPremiumModelSelection('@cf/zai-org/glm-4.7-flash', 'pro')).toBe(false);
    expect(isPremiumModelSelection('direct/openai/gpt-4.1', 'pro')).toBe(false);
    expect(isPremiumModelSelection('googleai/gemini-2.5-pro', 'pro')).toBe(false);
    expect(isPremiumModelSelection('evermind/some/ref', 'pro')).toBe(false);
  });

  it('treats an absent / blank pin as no selection', () => {
    expect(isPremiumModelSelection(undefined, 'pro')).toBe(false);
    expect(isPremiumModelSelection('', 'pro')).toBe(false);
    expect(isPremiumModelSelection('   ', 'pro')).toBe(false);
  });

  it('classifies a paid model as premium for a FREE plan (it is off their pool)', () => {
    // A Free tenant can use it once their billing profile/card is validated.
    expect(isPremiumModelSelection('openai/o1-pro', 'free')).toBe(true);
  });
});

/**
 * A cloud run dispatches through the internal proxy, NOT the gateway HTTP route, so the
 * route's premium gate never sees it. Since an agent's `base_model` is user-settable,
 * `pickCloudModel` is the ONLY thing standing between an un-entitled tenant and an
 * ungated premium model on our metered key.
 */
describe('pickCloudModel — premium gate', () => {
  const PREMIUM = 'openai/o1-pro'; // paid, OpenRouter, off every plan pool
  const inPoolPaid = modelPoolForPlan('pro').find((m) => m.includes('/'))!;

  it('honours a premium pin for a paid tenant WITH a validated card', () => {
    const pick = pickCloudModel(PREMIUM, 'pro', false, { premiumEntitled: true });
    expect(pick).toEqual({ model: PREMIUM, strict: true });
  });

  it('IGNORES a premium pin when the tenant is not premium-entitled (no validated card)', () => {
    const pick = pickCloudModel(PREMIUM, 'pro', false, { premiumEntitled: false });
    expect(pick.model).not.toBe(PREMIUM);
    // Degrades to the plan's coding default rather than erroring a background run.
    expect(pick.strict).toBe(false);
  });

  it('defaults to NOT entitled when the option is omitted (fail closed)', () => {
    const pick = pickCloudModel(PREMIUM, 'pro');
    expect(pick.model).not.toBe(PREMIUM);
  });

  it('still honours a NON-premium in-pool pin for a paid tenant without premium', () => {
    const pick = pickCloudModel(inPoolPaid, 'pro', false, { premiumEntitled: false });
    expect(pick).toEqual({ model: inPoolPaid, strict: true });
  });

  it('honours a premium pin under a premium override', () => {
    // premiumOverride comps premium access, so the caller resolves premiumEntitled=true.
    const pick = pickCloudModel(PREMIUM, 'free', true, { premiumEntitled: true });
    expect(pick).toEqual({ model: PREMIUM, strict: true });
  });
});
