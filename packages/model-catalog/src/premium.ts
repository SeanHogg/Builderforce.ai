/**
 * THE premium-selection rule — the one the gateway gate, the usage surcharge and the
 * model picker all read, so the picker can never offer a model the gateway would reject.
 *
 * A PREMIUM selection is an explicit pin on a PAID OpenRouter model that the caller's own
 * plan pool does not already route: it runs on the platform's metered OpenRouter key, so it
 * needs billing details and a validated card, and is billed at OpenRouter cost + a flat
 * 1¢/request. Everything else is not premium: no pin, another vendor's id (`@cf/*`,
 * `direct/*`, `googleai/*`, …: plan-pool or BYO paths), a `:free` OpenRouter id (the free
 * tier), or an id the plan's curated pool already reaches.
 *
 * The rule takes FACTS, not a host's types — each host derives them its own way (the Worker
 * from `vendorForModel` + the plan pool, the browser from the catalog record's `pool`
 * mark) and the verdict stays one function. `:free` is the free test on both sides: the
 * gateway sees only the id at gate time, and the picker must agree with the gate.
 * Pure and I/O-free.
 */

import { isFreeModelId } from './tier.js';

/** What a host knows about one model selection. */
export interface PremiumSelectionFacts {
  /** The model id as pinned. Empty / blank means nothing is pinned. */
  id: string | null | undefined;
  /** True when the id dispatches through OpenRouter (not a plan-native or BYO vendor id). */
  routedByOpenRouter: boolean;
  /** True when the caller's plan pool already routes this id. */
  inPlanPool: boolean;
}

export function isPremiumModelSelection(facts: PremiumSelectionFacts): boolean {
  const id = typeof facts.id === 'string' ? facts.id.trim() : '';
  if (!id) return false;
  if (!facts.routedByOpenRouter) return false;
  if (isFreeModelId(id)) return false;
  return !facts.inPlanPool;
}
