/**
 * The host run's model failover (PRD 51 D3): brain-embedded's ONE resolver
 * (`failoverPolicyFor`) over the run's pick, routing and model surface, and the run's
 * `pickFallbackModel` derived from that policy. The same rule the web chat applies.
 */
import {
  failoverPickFallback,
  failoverPolicyFor,
  nextFallbackModel,
  type FailoverPolicy,
  type FailoverSettings,
  type ModelFallbackSurface,
} from "@seanhogg/builderforce-brain-embedded";

export function runFailoverPolicy(
  pick: { model?: string; routingMode?: "auto" | "byo_pool" },
  surface: Parameters<typeof failoverPolicyFor>[0]["surface"],
  settings: FailoverSettings,
): FailoverPolicy {
  return failoverPolicyFor({ model: pick.model ?? null, routingMode: pick.routingMode ?? null, surface, settings });
}

export function runPickFallback(
  policy: FailoverPolicy,
  pick: { modelStrict?: boolean },
  surface: ModelFallbackSurface | null,
): ((tried: readonly string[]) => string | undefined) | undefined {
  return failoverPickFallback(policy, { strict: !!pick.modelStrict, internalNext: (tried) => nextFallbackModel(surface, tried) });
}
