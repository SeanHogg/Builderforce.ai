/**
 * The pre-dispatch gates of `POST /v1/chat/completions` — strict-pin entitlement,
 * premium (any-paid-OpenRouter) selection, and the Idempotency-Key replay / no-op
 * guard. Each returns the refusal `Response` to send, or what the handler needs to
 * carry on; none of them dispatches anything.
 */
import { isPaidPlan, type PlanTier } from '@builderforce/spend-contract';
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import { resolveStrictPin, isPremiumModelSelection, type ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { vendorForModel } from '../../../application/llm/vendors';
import { parsePlan } from '../../../domain/tenant/effectivePlan';
import { isUnmeteredAccess } from '../../../domain/tenant/limitResolver';
import { entitledPremiumOverride } from './completionPoolAccess';
import { findRecentIdempotentUsage } from '../../../application/llm/gatewayUsageLog';
import { decideReplay, IDEMPOTENT_REPLAY_HEADER, type IdempotencyStore } from '../../../application/shared/idempotentReplay';
import { evaluatePremiumModelAccess, premiumModelGateBody } from '../../../domain/tenant/planFeatures';
import { planFeatureUnavailable } from '../../../application/credits/creditRefusals';
import { planLimitRefusalResponse } from '../../middleware/planLimitRefusal';
import type { TenantAccess } from './access';

/**
 * ── Strict-pin entitlement gate ─────────────────────────────────────────
 * Strict pin = dispatch ONLY the named `model`, NO substitution; an
 * unavailable model 503s instead of silently swapping (eval / reproducibility
 * runs). Accepts the public `strict: true` body flag, the `?strict=true`
 * query param, or the gateway-internal `modelStrict` cloud agents set — all
 * resolved by `resolveStrictPin`, then normalized onto `body.modelStrict` so
 * the proxy dispatch + trace logger see one canonical flag.
 *
 * Free tenants can't strict-pin — a single misbehaving model would otherwise
 * drain their daily budget with retries. Paid plans, superadmin-issued
 * daily-limit overrides, superadmin callers, unmetered callers (the plan
 * usage-limit exemption, `isUnmeteredAccess`), and a pin on the tenant's OWN
 * connected provider bypass. Returns the 402 to send, or null.
 */
export function gateStrictPin(
  c: Context<HonoEnv>,
  access: TenantAccess,
  body: ChatCompletionRequest,
  byoVendors: ReadonlySet<string>,
): Response | null {
  const bodyAny = body as Record<string, unknown>;
  const queryStrict = c.req.query('strict') === 'true';
  const wantsStrict = resolveStrictPin(bodyAny, queryStrict);
  if (!wantsStrict) return null;
  // A free tenant may strict-pin a model their OWN connected provider serves —
  // they pay their provider directly, so the "a bad model drains the budget"
  // concern doesn't apply. Any other free-plan strict pin still needs a paid plan.
  const pinnedVendor = typeof bodyAny.model === 'string' ? vendorForModel(bodyAny.model) : null;
  const pinnedIsByo = pinnedVendor != null && byoVendors.has(pinnedVendor);
  const strictAllowed = access.isSuperadmin
                     || isPaidPlan(access.effectivePlan)
                     || access.tenantUsageOverride !== null
                     || isUnmeteredAccess(access)
                     || pinnedIsByo;
  if (!strictAllowed) {
    // 402 Payment Required — the ONE plan-limit refusal; the client's wall owns the copy.
    return planLimitRefusalResponse(planFeatureUnavailable(access.effectivePlan as PlanTier));
  }
  // Canonicalize: downstream (LlmProxyService.complete dispatch branch,
  // traceLogger) keys off `modelStrict`, so set it once here.
  body.modelStrict = true;
  return null;
}

/**
 * ── Premium (any-paid-OpenRouter) model selection ────────────────────────
 * Picking an OpenRouter model OUTSIDE the plan's curated pool is the premium
 * tier: it routes on OUR metered OpenRouter key, so it needs billing details and
 * a validated card (superadmin / premium override / unmetered caller bypass). A model the tenant's
 * OWN connected provider serves is NOT premium — that's BYO, funded by them, so
 * it stays on the frontier-access rule and never reaches this gate.
 */
export async function gatePremiumSelection(
  c: Context<HonoEnv>,
  access: TenantAccess,
  body: ChatCompletionRequest,
  byoVendors: ReadonlySet<string>,
): Promise<{ blocked: Response } | { premiumSelected: boolean; pinnedModel: string }> {
  const bodyAny = body as Record<string, unknown>;
  const pinnedModel = typeof bodyAny.model === 'string' ? bodyAny.model.trim() : '';
  const pinnedIsByoVendor = !!pinnedModel && byoVendors.has(vendorForModel(pinnedModel));
  const premiumSelected = !pinnedIsByoVendor
    && isPremiumModelSelection(pinnedModel, access.effectivePlan, access.premiumOverride);
  if (premiumSelected) {
    const premium = evaluatePremiumModelAccess({
      effectivePlan: parsePlan(access.effectivePlan),
      // An unmetered caller (the plan usage-limit exemption) has no plan walls: it passes as
      // the premium override does — the SAME override `/v1/models` lists with.
      premiumOverride: entitledPremiumOverride(access),
      isSuperadmin: access.isSuperadmin,
      cardValidated: access.cardValidated,
    });
    if (!premium.entitled) return { blocked: c.json(premiumModelGateBody(premium), 402) };
    // Entitled is bounded by the wallet, not a daily cap: the credit gate that follows
    // refuses a paid pin at zero credits and holds the call's maximum.
  }
  return { premiumSelected, pinnedModel };
}

/**
 * ── Idempotency-Key replay (shared store; 10-min usage-log guard) ───────
 * First choice: REPLAY the cached original response body (200) so a cron
 * retry gets the original answer transparently [1232]. Fallback (no cached
 * body — e.g. the original was streamed, or is still in-flight, or KV is
 * unbound): the DB no-op guard returns 409 so the retry can't double-charge.
 * Returns the replay / 409 to send, or null to proceed.
 */
export async function replayIdempotentRequest(
  c: Context<HonoEnv>,
  tenantId: number,
  idempotencyKey: string,
  store: IdempotencyStore,
  fingerprint: string,
): Promise<Response | null> {
  try {
    const decision = decideReplay(await store.get(tenantId, idempotencyKey), fingerprint);
    if (decision.kind === 'replay') {
      return new Response(decision.response.body, {
        status: decision.response.status,
        headers: {
          'content-type': decision.response.contentType ?? 'application/json',
          [IDEMPOTENT_REPLAY_HEADER]: 'true',
        },
      });
    }
  } catch (error) { /* store miss/error → fall through to the no-op guard */
    reportCaughtError(error, { source: 'presentation/routes/llm/chatCompletionGates.ts', operation: 'replayIdempotentRequest' });
  }
  const prior = await findRecentIdempotentUsage(c.env, tenantId, idempotencyKey);
  if (prior) {
    return c.json({
      error: `Idempotency-Key '${idempotencyKey}' was used at ${prior.createdAt?.toISOString()}. Treat this as a no-op retry.`,
      code: 'idempotent_replay',
      previousRequest: { id: prior.id, createdAt: prior.createdAt?.toISOString() },
    }, 409);
  }
  return null;
}
