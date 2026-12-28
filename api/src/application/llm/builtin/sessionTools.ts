import { sessionTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * session built-in tools — the `session` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { resolveIsSuperadmin } from '../../../infrastructure/auth/superadminFlag';
import { modelPoolForPlan, productNameForPlan, isPremiumModelSelection } from '../LlmProxyService';
import { catalogEntry, tierForModel, vendorForModel } from '../vendors';
import { evaluatePremiumModelAccess } from '../../../domain/tenant/planFeatures';
import { parsePlan } from '../../../domain/tenant/effectivePlan';
import { str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { resolveTenantPlan } from '../../tenant/tenantPlanSnapshot';

export const SESSION_TOOLS: BuiltinTool[] = [
  // ---- Session ----
  {
    ...definitions['session.current_model'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('Model info requires the platform environment.');
      const access = await resolveTenantPlan(ctx.env, ctx.tenantId);

      const observed = str(a.model).trim();
      // With no observed id, report what the plan would resolve to. This is the plan's
      // pool leader, NOT a promise: auto-select re-decides per turn (a connected BYO
      // account or the learned reorder can lead), which `source` makes explicit.
      const planPool = modelPoolForPlan(access.effectivePlan, access.premiumOverride);
      const model = observed || planPool[0] || '';
      if (!model) return { model: null, source: 'unknown', plan: access.effectivePlan };

      const entry = catalogEntry(model);
      const premiumSelection = isPremiumModelSelection(model, access.effectivePlan, access.premiumOverride);
      const premiumAccess = evaluatePremiumModelAccess({
        effectivePlan: parsePlan(access.effectivePlan),
        premiumOverride: access.premiumOverride,
        isSuperadmin: await resolveIsSuperadmin(ctx.env, ctx.userId),
        cardValidated: access.cardValidated,
      });

      return {
        model,
        // 'observed' → the id that actually served the turn (exact).
        // 'plan_default' → nothing observed was supplied; the gateway auto-selects per
        //   turn, so this is the plan's leading model, not necessarily what ran.
        source: observed ? 'observed' : 'plan_default',
        vendor: vendorForModel(model),
        tier: tierForModel(model),
        label: entry?.label ?? null,
        brand: entry?.brand ?? null,
        contextWindow: entry?.contextWindow ?? null,
        plan: access.effectivePlan,
        product: productNameForPlan(access.effectivePlan, access.premiumOverride),
        inPlanPool: planPool.includes(model),
        premiumSelection,
        premiumAccess: { entitled: premiumAccess.entitled, reason: premiumAccess.reason, ...(premiumAccess.unlock ? { unlock: premiumAccess.unlock } : {}) },
      };
    },
  },
];
