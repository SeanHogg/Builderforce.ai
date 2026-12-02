/**
 * THE order of a tenant's connected models for one call — shared by the gateway seed
 * and the cloud-run pick, so a chat turn and a cloud run with the same role and the
 * same evidence lead with the same model.
 *
 * 1. The role orders by its model ladder, then tier and price ({@link orderForRole}).
 * 2. Where the role lets the system choose ({@link roleUsesLearnedRanking}), models
 *    with enough evidence re-rank by what they actually delivered; the role order
 *    stays the tie-break and the order for everything still cold — except that an
 *    untried model stronger than every measured one keeps the lead on a quality-first
 *    role ({@link liftUntriedStronger}), so evidence cannot seal out a better coder.
 * 3. Vendor HEALTH is re-applied last, so a good history cannot lift a vendor that is
 *    failing right now back to the lead.
 *
 * Never adds, drops or invents a model. Pure.
 */

import type { ModelRole } from '@builderforce/agent-tools';
import { rankModelsForAction, type ActionModelRankStat, type RoutingExploration } from '@builderforce/learned-routing';
import type { CatalogView } from '@builderforce/model-catalog';
import type { ArcStage } from '@builderforce/workload';
import { resolveRoleObjective, roleUsesLearnedRanking } from './objective.js';
import { latencySnapshot } from './latency.js';
import { roleAppliesLatencyGuard, type LatencyGuardInput } from './latencyGuard.js';
import { orderForRole } from './orderForRole.js';
import { liftUntriedStronger } from './untriedStronger.js';

export interface RankConnectedOptions {
  role?: ModelRole;
  arcStage?: ArcStage;
  /** Vendors known to be failing — never lead, whatever tier or history says. */
  demotedVendors?: ReadonlySet<string>;
  /** Learned per-model stats for this call. Absent or cold -> the role order stands. */
  stats?: ReadonlyArray<ActionModelRankStat>;
  minSamples?: number;
  /** Client SSM recall nudge on top of the learned score. */
  bias?: Record<string, number>;
  /** Thompson exploration (cost PRD D3) — the host passes it only when the lever is on
   *  and the call may explore (no strict pin, BYO-strict chain or premium override).
   *  Absent = the deterministic learned order. */
  explore?: RoutingExploration;
  /** Latency guard input for the code/verify failover ranking (fix #8). Defaults to the
   *  package store's `latencySnapshot()` with the pool's first model as primary; the
   *  guard applies only when `role` is code or verify — other roles pass it through
   *  untouched. Set `primaryUnavailable` when the primary is unreachable to lift the guard. */
  latency?: LatencyGuardInput;
}

export function rankConnectedForRole(
  models: readonly string[],
  view: CatalogView,
  opts: RankConnectedOptions = {},
): string[] {
  const objective = resolveRoleObjective(opts.role, opts.arcStage);
  // Fix #8: code/verify failover ranks against measured p50 latency. Default source is
  // the package store; the pool's first model is the primary unless the caller says otherwise.
  const latencyGuard = roleAppliesLatencyGuard(opts.role)
    ? (opts.latency ?? { primary: models[0], latency: latencySnapshot() })
    : undefined;
  const byRole = orderForRole(models, objective, view, opts.demotedVendors, latencyGuard, opts.role);
  if (!roleUsesLearnedRanking(opts.role, opts.arcStage)) return byRole;
  const bias = opts.bias && Object.keys(opts.bias).length > 0 ? opts.bias : undefined;
  const learned = rankModelsForAction(byRole, opts.stats, {
    minSamples: opts.minSamples,
    ...(bias ? { bias } : {}),
    ...(opts.explore ? { explore: opts.explore } : {}),
  });
  const lifted = liftUntriedStronger(learned, opts.stats, objective, view, opts.minSamples, opts.role);
  // Objective 0 and no role: health and latency re-applied, the learned order otherwise kept.
  return orderForRole(lifted, 0, view, opts.demotedVendors, latencyGuard);
}
