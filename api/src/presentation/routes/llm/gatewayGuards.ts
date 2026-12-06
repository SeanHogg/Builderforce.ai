/**
 * Per-request gateway guards shared by the LLM route modules — the usage surface,
 * work-attribution hints and the token-cap gate.
 * Each answers from the request plus a {@link TenantAccess}; the reads behind them
 * are application-layer calls.
 */
import type { Context } from 'hono';
import type { Env, HonoEnv } from '../../../env';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import { readUsageWorkHints, resolveUsageWorkHints, withVerifiedChat, type UsageWorkHints } from '../../../application/llm/usageWorkHints';
import { isUsageSurface, type UsageSurface } from '../../../application/llm/usageLedger';
import type { PlanTier } from '@builderforce/spend-contract';
import { requestDb } from '../../../application/shared/dbHandle';
import { getTenantDayMonthTokens, utcNextDayStart, utcNextMonthStart } from '../../../application/llm/tokenUsage';
import { getTenantTokenAvailability } from '../../../application/llm/tenantTokenAvailability';
import { getMemberSpendAvailability, maybeEmitSpendNotification } from '../../../application/consumption/memberSpend';
import { dailyTokenLimitReached, seatSpendCapReached } from '../../../application/credits/creditRefusals';
import { millicentsToCents } from '../../../domain/shared/money';
import { isReservedClientRunId } from '../../../domain/execution/cloudRunId';
import { planLimitRefusalResponse } from '../../middleware/planLimitRefusal';
import type { TenantAccess } from './access';

/**
 * Which modality produced a gateway call, for the usage row's `surface` (drives
 * the BYO metering exemption — own-machine on-prem/VSIX BYO is free, cloud is
 * charged). A client may hint via `X-Builderforce-Surface`, but the header is
 * NEVER trusted to grant an own-machine (on_prem/vsix) surface unless the auth
 * path corroborates it: only an agentHost-key–authenticated call (`bfa_*`/`clk_*`,
 * i.e. `access.agentHostId != null`) is on the user's own machine by definition.
 * A web JWT or `bfk_*` tenant key may NOT self-declare on_prem/vsix — otherwise a
 * BYO caller could set the header and dodge the plan cap (the exemption in
 * tokenUsage.notFreeByoRow keys off surface∈{on_prem,vsix}). Such callers are
 * clamped to 'web' (still billable). Funded (byo=false) calls are billable
 * regardless of surface, so this only tightens the BYO exemption.
 * (Cloud runs never come through this HTTP path — they record via
 * recordCloudUsage with surface 'cloud'.) */
export function resolveUsageSurface(c: Context<HonoEnv>, access: TenantAccess): UsageSurface {
  const hinted = (c.req.header('x-builderforce-surface') ?? '').toLowerCase();
  const isKnown = isUsageSurface(hinted);
  // An agentHost credential authenticated → the call genuinely originates on the
  // user's own machine, so honor the client hint (on_prem/vsix/…) or default to
  // on_prem.
  if (access.agentHostId != null) {
    return isKnown ? (hinted as UsageSurface) : 'on_prem';
  }
  // Web JWT / bfk_* machine key: the auth path does NOT corroborate an own-machine
  // surface, so an own-machine hint is ignored (clamped to 'web'). Non-exempt
  // hints (web/cloud/sdk/rovr) are still honored for accurate attribution.
  if (isKnown && hinted !== 'on_prem' && hinted !== 'vsix') return hinted as UsageSurface;
  return 'web';
}

/**
 * Resolve validated work-attribution hints for THIS request.
 *
 * Gateway, image and on-prem rows previously wrote `attribution: { agentHostId }`
 * and nothing else, so every one of them landed with a NULL ticket and project and
 * disappeared from the per-ticket / per-project cost rollups — which is to say
 * "what did this ticket cost" quietly excluded the surface most spend goes through.
 * The hints are validated against the authenticated tenant (see `usageWorkHints`),
 * so a caller cannot attribute its spend to somebody else's ticket, and a hint that
 * does not check out is dropped rather than allowed to fail the completion.
 */
export async function resolveWorkHints(c: Context<HonoEnv>, access: TenantAccess, metadata?: unknown): Promise<UsageWorkHints> {
  return resolveUsageWorkHints(
    c.env,
    access.tenantId,
    readUsageWorkHints((name) => c.req.header(name), metadata),
  );
}

/**
 * THE caller attribution of a gateway request, read once at the trust boundary: the
 * validated work hints, and the caller's metadata with any chat id that is not a chat
 * in this tenant removed (PRD 36, D2 — a device-local chat number must not bill or
 * narrate somebody else's conversation). `body.metadata` is rewritten to match, so the
 * trace's stored request body and every later reader agree with the usage row.
 * Never fails the request: an unverifiable id is dropped, not refused.
 */
export async function resolveCallerAttribution(
  c: Context<HonoEnv>,
  access: TenantAccess,
  body: Record<string, unknown>,
): Promise<{ workHints: UsageWorkHints; callerMetadata: Record<string, unknown> | null }> {
  const raw = (body.metadata as Record<string, unknown> | undefined) ?? null;
  const workHints = await resolveWorkHints(c, access, raw);
  let callerMetadata = withVerifiedChat(raw, workHints);
  // Cloud usage is recorded in-process. An HTTP caller cannot attribute a model call to it.
  if (callerMetadata && typeof callerMetadata.runId === 'string' && isReservedClientRunId(callerMetadata.runId)) {
    const { runId: _reserved, ...verified } = callerMetadata;
    callerMetadata = Object.keys(verified).length ? verified : null;
  }
  if (callerMetadata !== raw) body.metadata = callerMetadata;
  return { workHints, callerMetadata };
}

/** What a passing {@link enforceTokenCaps} returns for the response headers/body. */
export interface TokenCapUsage {
  usageToday: number;
  planDailyLimit: number;
}

/**
 * Enforce the per-tenant token caps — the daily burst guard (plan + optional
 * per-agentHost) and the per-seat spend cap. There is no monthly token allowance any
 * more: monthly spend is the AI-credit wallet (`creditGate`). Shared by
 * `/v1/chat/completions`, the our-models branch of `/v1/messages` and
 * `/v1/embeddings` so no surface can bill on our pool without the gate. Returns the
 * 402 plan-limit refusal `Response` to send (a cap exceeded — 429 is reserved for true
 * rate limiting), or the usage numbers for the response headers when the request may
 * proceed.
 *
 * The plan cap decision + the superadmin(-owned-account) bypass are NOT implemented
 * here — they come from the ONE shared entry {@link getTenantTokenAvailability} (the
 * same the cron sweeps + Run-now use), so there is no parallel cap logic to drift.
 * This function only layers the gateway-specific per-agentHost daily cap on top and
 * answers through `planLimitRefusalResponse`. Usage totals are **cache-discounted** (cache_read ~0.1x,
 * cache_creation ~1.25x) inside the shared accountant.
 */
export async function enforceTokenCaps(
  c: Context<HonoEnv>,
  access: TenantAccess,
): Promise<{ blocked: Response } | TokenCapUsage> {
  const db = requestDb(c);

  // Plan-level caps + the superadmin(-owned-account) bypass come from the ONE shared
  // entry — the SAME `getTenantTokenAvailability` the cron manager sweep, autonomous
  // executor, and Run-now gate use — so there is a single definition of "out of
  // tokens" and the superadmin rule can never diverge between paths. We hand it the
  // already-resolved principal superadmin flag (`access.isSuperadmin` — covers the
  // `bfk_*` key-creator that has no user row, so no user query is issued) and the
  // acting user id; the resolver additionally treats a tenant OWNED by a superadmin as
  // unlimited (cached), and only scans usage for a genuinely capped tenant.
  const availability = await getTenantTokenAvailability(
    db,
    access.tenantId,
    {
      actingUserId: access.userId,
      actingIsSuperadmin: access.isSuperadmin,
      // The gateway already resolved the plan snapshot on `access` — reuse it so the
      // shared resolver skips a redundant tenant-row read on this hot path.
      planSnapshot: { effectivePlan: access.effectivePlan, limitsEffectiveFrom: access.limitsEffectiveFrom, tenantUsageOverride: access.tenantUsageOverride },
    },
    c.env,
  );

  // Header/meter convention: `-1` (unlimited) surfaces as 0.
  const planDailyLimit = availability.dailyLimit > 0 ? availability.dailyLimit : 0;
  const planUnlimited = availability.dailyLimit <= 0;
  const plan = access.effectivePlan as PlanTier;

  // Per-agentHost daily cap — a gateway-only operational limit set per agentHost in the
  // portal, INDEPENDENT of the tenant plan (so it still applies even to an unlimited /
  // superadmin tenant, unchanged from before). It needs today's usage: the shared
  // resolver already scanned it for a capped tenant; for an unlimited tenant it returns
  // 0, so scan once here only when a host cap is actually set.
  const hasHostCap = access.agentHostId !== null && access.agentHostTokenDailyLimit !== null;
  let usageToday = availability.usageToday;
  if (hasHostCap && planUnlimited) {
    usageToday = (await getTenantDayMonthTokens(c.env, db, access.tenantId)).day;
  }
  const dailyResetsAt = utcNextDayStart().toISOString();
  if (hasHostCap && usageToday >= (access.agentHostTokenDailyLimit as number)) {
    return {
      blocked: planLimitRefusalResponse(dailyTokenLimitReached(plan, {
        used: usageToday,
        limit: access.agentHostTokenDailyLimit as number,
        resetsAt: dailyResetsAt,
      })),
    };
  }

  // Plan daily burst guard — the exhaustion verdict is the shared resolver's.
  if (!availability.hasTokens && availability.reason === 'daily_exhausted') {
    return {
      blocked: planLimitRefusalResponse(dailyTokenLimitReached(plan, {
        used: usageToday,
        limit: planDailyLimit,
        resetsAt: dailyResetsAt,
      })),
    };
  }

  // Per-seat monthly SPEND cap (Teams, owner-configured). A tenant that doesn't
  // BYO a key runs paid models on our OpenRouter account, metered at the OpenRouter
  // rate into `llm_usage_log.cost_usd_millicents` (BYO rows are 0). Once a seat's
  // month-to-date spend reaches its cap, pause NEW paid spend for that seat. Skipped
  // for non-Teams plans, seats with no cap, superadmin operators, and machine
  // credentials with no user (all handled inside getMemberSpendAvailability — the ONE
  // definition of the rule, shared with the owner overview + notifications). Fail-open
  // on any error so a scan blip never blocks a run.
  if (access.userId) {
    let spend: Awaited<ReturnType<typeof getMemberSpendAvailability>> | null = null;
    try {
      spend = await getMemberSpendAvailability(db, c.env, access.tenantId, access.userId, {
        effectivePlan: access.effectivePlan,
        actingUserId: access.userId,
        actingIsSuperadmin: access.isSuperadmin,
      });
    } catch (error) {
      reportCaughtError(error, { source: 'presentation/routes/llm/gatewayGuards.ts', operation: 'enforceTokenCaps.memberSpend', context: { tenantId: access.tenantId } });
      spend = null; // fail open
    }
    if (spend && spend.seatControlsEnabled && spend.capMillicents != null) {
      // Ping the seat + owners as they cross 50/80/100% — off the hot path.
      const notifyPromise = maybeEmitSpendNotification(db, c.env as Env, access.tenantId, access.userId, spend);
      try { c.executionCtx.waitUntil(notifyPromise); } catch { void notifyPromise.catch((error) => {
        reportCaughtError(error, { source: 'presentation/routes/llm/gatewayGuards.ts', operation: 'enforceTokenCaps' });
      }); }
      if (!spend.hasBudget) {
        return {
          blocked: planLimitRefusalResponse(seatSpendCapReached(plan, {
            usedUsdCents: millicentsToCents(spend.spentMillicents),
            limitUsdCents: millicentsToCents(spend.capMillicents),
            resetsAt: utcNextMonthStart().toISOString(),
          })),
        };
      }
    }
  }

  return { usageToday, planDailyLimit };
}
