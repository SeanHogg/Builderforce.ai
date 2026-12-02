/**
 * Latency-aware failover (fix #8) — the ORDERING half of the rule.
 *
 * Measured incident (VS Code chat #60338): failover moved small one-call code and
 * verify turns from a ~6s primary onto a model at 97s/46s/25s a turn. The hand-off
 * ranked by tier and price alone; it had no idea what the model it chose cost in
 * wall-clock time.
 *
 * The rule applied here: while ordering failover candidates for a CODE or VERIFY
 * role, a candidate whose recorded p50 turn latency is more than
 * {@link MAX_FAILOVER_LATENCY_RATIO}× the primary's p50 is demoted below every
 * candidate within the budget. Ordering only — never adds, drops or vetoes a model,
 * and when every candidate is over budget they keep their relative order rather than
 * all collapsing (a slow model still beats none). The guard lifts entirely when the
 * primary is down or unreachable, and a model with no recorded latency is not
 * evidence of slowness: it stays exactly where the rest of the ranking put it.
 */

import type { ModelRole } from '@builderforce/agent-tools';
import { MAX_FAILOVER_LATENCY_RATIO, withinLatencyBudget, type LatencyGuardInput } from '@builderforce/run-policy';

// The ratio and the input type are owned by run-policy; re-exported so the router's public surface is unchanged.
export { MAX_FAILOVER_LATENCY_RATIO, type LatencyGuardInput };

/** The roles whose failover ranking must respect measured latency (code and verify turns). Pure. */
export function roleAppliesLatencyGuard(role: ModelRole | undefined): boolean {
  return role === 'code' || role === 'verify';
}

/**
 * 0 when the model keeps its place (guard lifted, unmeasured on either side, the
 * primary itself, or within budget) and 1 when it is over budget and must sort
 * behind every 0. Feeds one extra sort key; it never adds or drops a model.
 */
export function latencyDemotion(model: string, input: LatencyGuardInput | undefined): number {
  // The budget test itself is run-policy's (one rule); this file only maps it to a sort key.
  return !input || withinLatencyBudget(model, input) ? 0 : 1;
}
