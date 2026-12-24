/**
 * tenantProxyForPlan — THE single builder for a tenant-scoped LLM proxy that threads
 * the tenant's connected BYO account.
 *
 * Every TENANT-FACING generative / agentic path (IDE chat, workforce-agent inference,
 * knowledge/PRD/QA/dataset/legal authoring, the workflow LLM node, compile-run, the
 * security-review agent, the Brain addressed-reply, the cloud coding loop) must build
 * its proxy through here so a connected frontier account (Claude subscription/OAuth or
 * a BYO api-key for anthropic/openai/google) is USED before the free/paid tiers — and
 * BYO-served resolutions are $0. Hand-rolling `resolveTenantLlmCredentials` +
 * `llmProxyForPlan` option-spreading per call site is exactly how BYO drift crept in
 * (an agent's default a Cloudflare Qwen id base model shadowing a live Claude subscription); this
 * makes the correct wiring the ONLY wiring.
 *
 * INTERNAL system utilities (chat/session summarisation, task classification, transcript
 * compaction, LLM-as-judge routing/eval, the Evermind distillation teacher, the platform's
 * own legal boilerplate) deliberately keep `ideProxy(env)` — they must NOT spend the
 * owner's frontier quota and are not "the tenant's agent doing work".
 *
 * Returns the proxy AND the resolved `byoVendors` set so the caller can gate any explicit
 * `model:` through {@link byoAwareModel} — a non-BYO explicit model (e.g. an agent's
 * default base model) must not shadow the connected flagship.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import {
  llmProxyForPlan,
  CODING_BACKSTOP_MODELS,
  PREMIUM_VENDOR_CALL_TIMEOUT_MS,
  explicitModelPreemptsByo,
  canonicalModelId,
  type ModelRefs,
  type LlmProxyService,
  type ChatCompletionRequest,
  type LlmProxyOptions,
  type ProxyResult,
} from './LlmProxyService';
import {
  resolveTenantLlmCredentials,
  type TenantLlmCredentials,
  byoVendorIdsFromCredentials,
  type TenantVendorKeys,
} from './tenantProviderKeyService';
import { recordProxyUsage } from './usageLedger';
import { recordAvoidedCall, recordServedWithoutModel } from './savingsLedger';
import { isUndispatchedOutcome } from './deterministic/deterministicCompletion';
import { resolveTenantPlan } from '../tenant/tenantPlanSnapshot';
import { tenantCreditRouting } from '../credits/tenantCreditPolicy';
import { buildDatabase } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { strictWhenConnected } from './fundingOrder';
import { reportedFallback } from '../observability/caughtErrorReporter';

/** The routing-ORDER options a tenant's credentials contribute to any proxy. */
export type ByoRoutingOptions = Pick<
  LlmProxyOptions,
  'byoVendorPriority' | 'byoAlertedVendors' | 'byoProviderPriorities' | 'openRouterConnections' | 'openRouterModelKeys' | 'byoSelectedModels'
>;

/**
 * The routing-ORDER half of a proxy's options, read off a tenant's credential set: the
 * connected accounts' precedence, which of them are known-broken right now, the OpenRouter
 * connections, and each provider's selected models.
 *
 * ONE derivation for every surface that builds a tenant proxy — this builder, the cloud
 * agent (both loops) and the gateway completion route. Each used to thread these fields by
 * hand, and a field added at one site and missed at the next is exactly how the chat and a
 * cloud run end up seeding different models for the same tenant.
 */
export function byoRoutingOptions(creds: TenantLlmCredentials): ByoRoutingOptions {
  return {
    ...(creds.vendorPriority.length ? { byoVendorPriority: creds.vendorPriority } : {}),
    ...(creds.alertedVendors?.length ? { byoAlertedVendors: creds.alertedVendors } : {}),
    ...(creds.providerPriorities?.length ? { byoProviderPriorities: creds.providerPriorities } : {}),
    ...(creds.openRouterConnections?.length ? { openRouterConnections: creds.openRouterConnections } : {}),
    ...(creds.openRouterModelKeys && Object.keys(creds.openRouterModelKeys).length ? { openRouterModelKeys: creds.openRouterModelKeys } : {}),
    ...(creds.byoSelectedModels && Object.keys(creds.byoSelectedModels).length ? { byoSelectedModels: creds.byoSelectedModels } : {}),
  };
}

interface TenantProxyOptions {
  /** Restrict failover to the curated coding pool + paid coding backstop (agentic
   *  tool-loops). Mirrors the gateway's agentic branch. */
  codingOnly?: boolean;
  /** Close the funded paid-overflow path (e.g. tenant hit its overflow $ cap). */
  disablePaidOverflow?: boolean;
  /** Pre-resolved plan, when the caller already has it (skips the extra DB read). Carry the
   *  usage override too (a `TenantPlanSnapshot` has it): an unlimited override is unmetered. */
  plan?: { effectivePlan: PlanTier; premiumOverride: boolean; tenantUsageOverride?: number | null };
}

interface TenantProxyResult {
  proxy: LlmProxyService;
  /** Gateway vendor ids the tenant can serve from their OWN connected account. Pass to
   *  {@link byoAwareModel} / `explicitModelPreemptsByo` to gate an explicit model pin. */
  byoVendors: Set<string>;
  /** The tenant's REGISTERED OpenRouter connection refs (`openrouter/<org>/<slug>`, 0382).
   *  Returned alongside `byoVendors` because a connection is rankable BYO that contributes
   *  no vendor id — every gate that consults one must consult both, or a precedence list
   *  led by a connection is silently ignored. See {@link explicitModelPreemptsByo}. */
  registeredModels: readonly string[];
  /** True when the tenant has ANY rankable account of their own — a connected provider OR
   *  a registered OpenRouter connection. The single "is this tenant BYO?" test; a
   *  `byoVendors.size > 0` check alone misses a connection-only tenant. */
  hasByo: boolean;
  /**
   * The plan this proxy was built for, resolved here (or passed in by the caller).
   *
   * Returned because a multi-turn caller sometimes needs the plan POOL and not just a
   * proxy — e.g. picking a different model after the current one proved it cannot emit
   * tool calls needs `codingModelsForPlan(...)`. Without this the caller either re-reads
   * the plan (a second DB round-trip for something already resolved) or guesses, and
   * guessing is how a failover ends up pointing at a model the tenant cannot reach.
   */
  plan: { effectivePlan: PlanTier; premiumOverride: boolean; autoOnly: boolean };
}

/** True when a resolved BYO api-key set has at least one usable key. */
function hasVendorKeys(v: TenantVendorKeys | null | undefined): boolean {
  return !!v && Object.values(v).some(Boolean);
}

/**
 * Build a tenant-scoped proxy with the tenant's connected BYO account threaded. Plan +
 * credentials are resolved together (best-effort: a failure degrades to the free plan /
 * no BYO, never throws on the hot path). When the caller passes `opts.plan` the extra
 * plan read is skipped.
 */
export async function tenantProxyForPlan(
  env: Env,
  tenantId: number,
  opts?: TenantProxyOptions,
): Promise<TenantProxyResult> {
  const [planFacts, creds] = await Promise.all([
    opts?.plan
      ? Promise.resolve({ ...opts.plan, tenantUsageOverride: opts.plan.tenantUsageOverride ?? null })
      : resolveTenantPlan(env, tenantId)
          .then((p) => ({ effectivePlan: p.effectivePlan, premiumOverride: p.premiumOverride, tenantUsageOverride: p.tenantUsageOverride }))
          .catch(reportedFallback(
            { effectivePlan: 'free' as const, premiumOverride: false, tenantUsageOverride: null as number | null },
            { source: 'application/llm/tenantProxy.ts', operation: 'tenantProxyForPlan.plan', context: { tenantId } },
          )),
    // A credential-resolution failure degrades to "nothing connected" — typed as
    // `TenantLlmCredentials` so this literal cannot silently omit a field the routing
    // options read (it omitted `alertedVendors` and widened the union instead).
    resolveTenantLlmCredentials(env, tenantId).catch(reportedFallback<TenantLlmCredentials>({
      anthropicOAuthToken: null,
      openaiCodexAuth: null,
      xaiOAuthToken: null,
      vendorKeys: {} as TenantVendorKeys,
      configuredProviders: [],
      unresolvedReasons: {},
      vendorPriority: [],
      alertedVendors: [],
      providerPriorities: [],
      openRouterConnections: [],
      openRouterModelKeys: {},
      registeredModels: [],
    }, { source: 'application/llm/tenantProxy.ts', operation: 'tenantProxyForPlan.credentials', context: { tenantId } })),
  ]);
  // THE credit policy decides whether operator-funded paid models may serve this tenant
  // (paid plan with credits). Free — and a paid plan at zero credits — routes Auto with the
  // paid overflow closed. No person is on this call, so no usage-limit exemption applies.
  const credit = await tenantCreditRouting(env, { tenantId, effectivePlan: planFacts.effectivePlan, tenantUsageOverride: planFacts.tenantUsageOverride });
  // Returned with the route, so a caller's failover surface reads the same `autoOnly` the proxy was built with.
  const plan = { effectivePlan: planFacts.effectivePlan, premiumOverride: planFacts.premiumOverride, autoOnly: credit.autoOnly };

  // The DISPATCH vendor ids (a subscription rides `openai-codex` / `xai-oauth`, not the
  // api-key vendor) — the same set the proxy's BYO boundary enforces, so a gated model
  // can't name a vendor the proxy would then filter out.
  const byoVendors = byoVendorIdsFromCredentials(creds);
  const registeredModels = creds.registeredModels ?? [];

  const proxy = llmProxyForPlan(env, plan.effectivePlan, plan.premiumOverride, {
    tenantId,
    ...(opts?.codingOnly ? { codingOnly: true, backstopModels: CODING_BACKSTOP_MODELS } : {}),
    ...(credit.autoOnly ? { autoOnly: true } : {}),
    ...(opts?.disablePaidOverflow || credit.disablePaidOverflow ? { disablePaidOverflow: true } : {}),
    ...(creds.anthropicOAuthToken ? { anthropicOAuthToken: creds.anthropicOAuthToken } : {}),
    ...(creds.openaiCodexAuth ? { openaiCodexAuth: creds.openaiCodexAuth } : {}),
    ...(creds.xaiOAuthToken ? { xaiOAuthToken: creds.xaiOAuthToken } : {}),
    ...(hasVendorKeys(creds.vendorKeys) ? { tenantVendorKeys: creds.vendorKeys } : {}),
    ...byoRoutingOptions(creds),
    // No person's preference here (agent/tenant call): a configured provider is strict.
    ...strictWhenConnected(creds.configuredProviders.length > 0),
    // Carry configured-vs-resolved state into the proxy so a fail-closed BYO 503 can
    // NAME the providers (and why each was unusable) rather than claiming none exists —
    // the same fields that drive `x-builderforce-byo-unresolved`, so the header and the
    // error body can never tell an operator two different stories.
    ...(creds.configuredProviders.length ? {
      byoDiagnostics: {
        configuredProviders: creds.configuredProviders,
        unresolvedReasons: creds.unresolvedReasons as Record<string, string>,
      },
    } : {}),
    // A connected BYO account is the PRIMARY path — lift the free plan's 15s fast-fail
    // budget so a (non-streaming) frontier completion on the tenant's own account isn't
    // aborted (`code 0 / no response`) and silently cascaded to the shared pool.
    ...(byoVendors.size > 0 ? { vendorCallTimeoutMs: PREMIUM_VENDOR_CALL_TIMEOUT_MS } : {}),
  });

  return {
    proxy,
    byoVendors,
    registeredModels,
    hasByo: byoVendors.size > 0 || registeredModels.length > 0,
    plan,
  };
}

/**
 * Resolve the `model` to pass to `.complete()` while honouring the connected account:
 * an explicit choice (agent base model, workflow node config, compile-run pin) is kept
 * ONLY when it preempts the BYO seed (nothing rankable connected, or the model is on the
 * tenant's OWN account / registered list — see {@link explicitModelPreemptsByo}).
 * Otherwise returns `undefined` so `.complete()` auto-seeds by the tenant's own BYO
 * precedence. Single helper so every call site gates its explicit model identically.
 *
 * Pass `registeredModels` (from {@link tenantProxyForPlan}) whenever you have it: without
 * it, a deliberately-pinned OpenRouter connection ref is discarded as "not BYO", and a
 * tenant whose only account IS a connection has every stale default treated as preempting.
 */
export function byoAwareModel(
  explicit: string | undefined | null,
  byoVendors: ReadonlySet<string> | null | undefined,
  registeredModels?: ModelRefs,
): string | undefined {
  // Rewrite a superseded id BEFORE the BYO gate reads it: `vendorForModel` inside
  // `explicitModelPreemptsByo` must see the id we will actually dispatch, or a stale
  // Anthropic pin could be judged against one id and then dispatched as another.
  const canonical = canonicalModelId(explicit) || undefined;
  return explicitModelPreemptsByo(canonical, byoVendors, registeredModels) ? canonical : undefined;
}

export interface CompleteForTenantOptions {
  /** Restrict failover to the curated coding pool + paid coding backstop (agentic
   *  tool turns). */
  codingOnly?: boolean;
  /** Meter this call in the usage ledger under this useCase (best-effort, background,
   *  no-ops on a streamed/error result with no usage). Omit to skip metering (e.g. a
   *  streamed route that meters from the stream itself). */
  meterUseCase?: string;
  /** An explicit model to gate against the connected account — an agent's base model,
   *  a workflow node's configured model, a compile-run pin. Defaults to `request.model`.
   *  Honored ONLY when it preempts the BYO seed (nothing connected, or it's on the
   *  tenant's own account); otherwise the connected flagship leads. */
  explicitModel?: string | null;
  traceId?: string;
  userId?: string | null;
  /** The project the call is about — narrows the response-cache scope (`cacheScope.ts`). */
  projectId?: number | null;
}

/**
 * Call the LLM on behalf of a tenant with their connected BYO account applied — THE
 * single implementation of a tenant-facing completion. In ONE place it: resolves the
 * connected account, gates the explicit model (a non-BYO pin can't shadow the connected
 * flagship — see {@link byoAwareModel}), dispatches, and optionally meters usage. Every
 * one-shot tenant-facing AI feature goes through here (directly, or via the
 * {@link TenantAiService} base class); multi-turn tool loops build the proxy once with
 * {@link tenantProxyForPlan} and reuse it across turns.
 */
export async function completeForTenant(
  env: Env,
  tenantId: number,
  request: ChatCompletionRequest,
  opts?: CompleteForTenantOptions,
): Promise<ProxyResult> {
  const { proxy, byoVendors, registeredModels } = await tenantProxyForPlan(env, tenantId, {
    ...(opts?.codingOnly ? { codingOnly: true } : {}),
  });
  const model = byoAwareModel(opts?.explicitModel ?? request.model, byoVendors, registeredModels);
  // The exact-match response cache is offered HERE — the one tenant-facing seam —
  // rather than to every caller individually, so the whole classify/extract/score
  // family gets it without each service opting in separately. The proxy still applies
  // its own eligibility rules on top (idempotent `useCase`, low temperature, no tools,
  // not streaming), so passing the tenant is permission to cache, never an instruction.
  const result = await proxy.complete(
    { ...request, model },
    undefined,
    opts?.traceId,
    undefined,
    {
      // THE cache scope: the person the call acts for (absent = tenant-internal) and the
      // project it is about, so one principal's answer is never replayed to another.
      responseCache: {
        tenantId,
        ...(opts?.userId ? { principal: { userId: opts.userId } } : {}),
        ...(opts?.projectId != null ? { projectId: opts.projectId } : {}),
      },
    },
  );
  // An UNDISPATCHED answer (cache hit, deterministic step) spent nothing, so metering it
  // would invent spend and inflate every per-model and per-tenant rollup that sums these rows.
  if (opts?.meterUseCase && !isUndispatchedOutcome(result.outcome)) {
    void recordProxyUsage(buildDatabase(env), env, {
      tenantId,
      userId: opts.userId ?? null,
      useCase: opts.meterUseCase,
      result,
    });
  }
  // ...but it DID answer the request: a replay is recorded as the call it saved, a
  // deterministic answer as a served-without-a-model counter.
  void recordUndispatchedAnswer(env, { tenantId, userId: opts?.userId ?? null, projectId: opts?.projectId ?? null }, result);
  return result;
}

/**
 * An UNDISPATCHED answer is never metered as spend — but it DID answer a request, and
 * the cost metrics count it as served without a model. THE one recorder for every door
 * that offers the caches and the deterministic step (this seam and `/v1/chat/completions`):
 *   • a `response_cache_hit` carrying its upstream usage → the call it saved, priced from
 *     that usage (measured);
 *   • a hit without stored usage, or a `deterministic` answer → a zero-token counter row.
 * No-op on a dispatched result.
 */
export function recordUndispatchedAnswer(
  env: Env,
  who: { tenantId: number; userId?: string | null; projectId?: number | null },
  result: ProxyResult,
): Promise<void> | undefined {
  if (!isUndispatchedOutcome(result.outcome)) return undefined;
  if (result.outcome !== 'response_cache_hit' || !result.cachedUsage) {
    return recordServedWithoutModel(buildDatabase(env), env, {
      tenantId: who.tenantId,
      userId: who.userId ?? null,
      ...(who.projectId != null ? { projectId: who.projectId } : {}),
      source: result.outcome === 'response_cache_hit' ? 'response_cache' : 'deterministic',
      model: result.resolvedModel,
    });
  }
  return recordAvoidedCall(buildDatabase(env), env, {
    tenantId: who.tenantId,
    userId: who.userId ?? null,
    ...(who.projectId != null ? { projectId: who.projectId } : {}),
    source: 'response_cache',
    model: result.resolvedModel,
    promptTokens: result.cachedUsage.promptTokens,
    completionTokens: result.cachedUsage.completionTokens,
    estimated: false,
  });
}

/**
 * Base class for a tenant-facing AI service. Subclass this instead of hand-rolling
 * `ideProxy` + credential resolution + option spreading + usage metering per feature —
 * the connected-account logic lives ONCE (in {@link completeForTenant}), so no service
 * can drift (the class of bug where an agent's default a Cloudflare Qwen id base model shadowed a
 * connected Claude subscription). INTERNAL system utilities (chat/session summarisation,
 * task classification, transcript compaction, LLM-as-judge routing) deliberately do NOT
 * extend this — they call `ideProxy(env)` directly so they never spend the owner's quota.
 */
export abstract class TenantAiService {
  protected constructor(protected readonly aiEnv: Env) {}

  /** Complete `request` on behalf of `tenantId` with the tenant's connected BYO account
   *  applied, the explicit model gated, and usage metered — the one call every subclass
   *  uses to reach the LLM. */
  protected completeForTenant(
    tenantId: number,
    request: ChatCompletionRequest,
    opts?: CompleteForTenantOptions,
  ): Promise<ProxyResult> {
    return completeForTenant(this.aiEnv, tenantId, request, opts);
  }
}
