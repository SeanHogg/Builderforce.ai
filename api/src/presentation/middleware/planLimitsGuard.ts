/**
 * Plan limits guard helpers.
 *
 * Usage — inline inside route handlers (not Hono middleware) so each guard can refuse
 * with the plan-limit 402 for the resource being created.
 *
 * Pattern:
 *   const guard = buildPlanLimitsGuard(db);
 *   const check = await guard.checkAgentHostLimit(tenantId);
 *   if (check) return planLimitRefusal(c, check);
 */

import type { PlanLimitRefusalInput, PlanTier } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { countTenantAgentHosts, countTenantProjects } from '../../application/tenant/tenantResourceCounts';
import { canAddAgentHost, canAddProject, canAddSeat } from '../../domain/tenant/PlanLimits';
import { resolveSubjectLimits } from '../../domain/tenant/tenantLimits';
import { tenantHasLimitsExemptMember } from '../../application/llm/tenantTokenAvailability';
import { resolveTenantEffectivePlan } from '../../application/tenant/tenantPlanSnapshot';
import { seatCapacityForTenant } from '../../application/tenant/seatCapacity';
import { planFeatureUnavailable } from '../../application/credits/creditRefusals';

/** The refusal input a guard hands `planLimitRefusal(c, …)`. */
export type LimitRefusal = PlanLimitRefusalInput;

/** THE refusal of a plan resource count: what the plan allows, and what is in use. */
function limitReached(plan: string, used: number, limit: number): LimitRefusal {
  return planFeatureUnavailable(plan as PlanTier, { used, limit });
}

export function buildPlanLimitsGuard(db: Db, env: Env) {
  // A tenant with an active usage-limits-exempt member (by default, a superadmin) is unlimited — the SAME operator
  // bypass the token-cap and cloud-run-count gates use ({@link tenantHasLimitsExemptMember}),
  // now extended to the plan resource caps (seats, projects, agent hosts) so an
  // operator/white-label account is never blocked by a plan limit. Best-effort:
  // any lookup failure falls through to the normal plan gate.
  const bypass = (tenantId: number): Promise<boolean> =>
    tenantHasLimitsExemptMember(db, tenantId, env);
  return {
    /** Returns the refusal if the tenant has reached their agentHost limit, otherwise null. */
    async checkAgentHostLimit(tenantId: number): Promise<LimitRefusal | null> {
      if (await bypass(tenantId)) return null;
      // The plan (cached snapshot) and the host count (cached, version-bumped by
      // every host insert/delete) are independent reads.
      const [plan, current] = await Promise.all([
        resolveTenantEffectivePlan(env, tenantId, db),
        countTenantAgentHosts(env, db, tenantId),
      ]);
      if (canAddAgentHost(plan, current)) return null;
      return limitReached(plan, current, resolveSubjectLimits(plan).maxAgentHosts);
    },

    /** Returns the refusal if the tenant has reached their project limit, otherwise null. */
    async checkProjectLimit(tenantId: number): Promise<LimitRefusal | null> {
      if (await bypass(tenantId)) return null;
      // The plan (cached snapshot) and the project count (cached, version-bumped by
      // every project insert/delete) are independent reads.
      const [plan, current] = await Promise.all([
        resolveTenantEffectivePlan(env, tenantId, db),
        countTenantProjects(env, db, tenantId),
      ]);
      if (canAddProject(plan, current)) return null;
      return limitReached(plan, current, resolveSubjectLimits(plan).maxProjects);
    },

    /** Returns the refusal if the tenant has reached their seat limit, otherwise null.
     *  A PENDING invitation is a promised seat, so it counts toward the tally —
     *  otherwise a manager could queue many invites under the cap and have them
     *  all auto-accept past the limit on signup (see `application/tenant/seatCapacity.ts`). */
    async checkSeatLimit(tenantId: number): Promise<LimitRefusal | null> {
      if (await bypass(tenantId)) return null;
      const { plan, maxSeats, members, pendingInvites } = await seatCapacityForTenant(db, env, tenantId);
      const current = members + pendingInvites;
      if (canAddSeat(plan, current)) return null;
      return limitReached(plan, current, maxSeats);
    },
  };
}
