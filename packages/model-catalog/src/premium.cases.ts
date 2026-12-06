/**
 * THE verdict table for `isPremiumModelSelection` — one fixture every host's test iterates
 * (the package's own, the gateway's `premiumParity.test.ts`, the browser's
 * `modelCatalog.premium.test.ts`), so the Worker and the picker are proven against the same
 * rows rather than two hand-kept copies. Each row states the FACTS a host derives (its own
 * way) and the verdict that must follow. A test fixture: not exported from the package index.
 */
export interface PremiumCase {
  label: string;
  id: string;
  /** The id dispatches through OpenRouter (not a plan-native or BYO vendor id). */
  routedByOpenRouter: boolean;
  /** The viewer's plan pool already routes the id. */
  inPlanPool: boolean;
  premium: boolean;
}

export const PREMIUM_CASES: readonly PremiumCase[] = [
  { label: 'paid OpenRouter id outside the pool', id: 'openai/o1-pro', routedByOpenRouter: true, inPlanPool: false, premium: true },
  { label: ':free tier', id: 'some-vendor/some-model:free', routedByOpenRouter: true, inPlanPool: false, premium: false },
  { label: 'in the viewer\'s plan pool', id: 'anthropic/claude-sonnet-5', routedByOpenRouter: true, inPlanPool: true, premium: false },
  { label: 'plan-native vendor', id: '@cf/zai-org/glm-4.7-flash', routedByOpenRouter: false, inPlanPool: false, premium: false },
  { label: 'BYO vendor path', id: 'direct/openai/gpt-4.1', routedByOpenRouter: false, inPlanPool: false, premium: false },
  { label: 'no pin', id: '', routedByOpenRouter: false, inPlanPool: false, premium: false },
];
