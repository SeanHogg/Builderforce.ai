/**
 * Model catalog + pool status surfaces.
 *
 * GET /v1/catalog — PUBLIC model catalog for the marketing /models page
 * GET /v1/models  — the caller's pool status, pickers and frontier/premium access
 * GET /v1/health  — per-model availability for the free/pro pools
 */
import { isPaidPlan } from '@builderforce/spend-contract';
import type { Hono } from 'hono';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import type { Env, HonoEnv } from '../../../env';
import { llmProxyForPlan, modelPoolForPlan, codingModelsForPlan } from '../../../application/llm/LlmProxyService';
import { allVendorFlagships } from '../../../application/llm/vendors';
import { proxyCanServe } from '../../../application/llm/gatewayCompletionProxy';
import { getCatalogCached } from '../../../application/llm/modelCatalog';
import { llmHealthReport } from '../../../application/health/platformHealth';
import { parsePlan } from '../../../domain/tenant/effectivePlan';
import { isUnmeteredAccess } from '../../../domain/tenant/limitResolver';
import { completionPoolAccess, entitledPremiumOverride, poolProduct } from './completionPoolAccess';
import { isApiBilled } from './apiWalletGate';
import { listTenantProviderKeys, byoVendorIdFor, type ProviderKeySummary } from '../../../application/llm/tenantProviderKeyService';
import { connectionModelRefs, connectionModelWindows, listOpenRouterConnections } from '../../../application/llm/openRouterConnectionService';
import { byoModelsFor } from '../../../application/llm/byoModelRouting';
import { ROUTER_CATALOG_ENTRY, ROUTER_MODEL_ID, ROUTER_STATUS_ENTRY } from '../../../application/llm/routerProduct';
import { listProviderModelSelections } from '../../../application/llm/providerModelSelection';
import { evaluateFrontierAccess, evaluatePremiumModelAccess } from '../../../domain/tenant/planFeatures';
import { requireTenantAccess, respondToAccessError, TenantAccessError, type TenantAccess } from './access';

/** A key refused its workspace must hear WHY (the editor reacts to the code); every other
 *  access failure still means "anonymous", which this advisory listing answers with the free pool. */
const WORKSPACE_REFUSAL_CODES = new Set(['editor_key_required', 'workspace_not_member', 'workspace_invalid']);

export function mountModelsRoutes(router: Hono<HonoEnv>): void {
  // No auth: this is the same OpenRouter catalog we proxy, served through the
  // read-through cache so the browser never calls OpenRouter directly and we
  // keep one shared, invalidatable copy. Pricing is OpenRouter's verbatim —
  // our Pro plan proxies these models at the same per-token price.
  router.get('/v1/catalog', async (c) => {
    const data = await getCatalogCached(c.env);
    // Cache at the edge too — the payload is identical for every visitor.
    c.header('Cache-Control', 'public, max-age=300, s-maxage=3600');
    // The router is a model of the public API: listed first, priced per call rather than per token.
    return c.json({ object: 'list', data: [ROUTER_CATALOG_ENTRY, ...data] });
  });

  router.get('/v1/models', async (c) => {
    let access: TenantAccess | null = null;
    try {
      access = await requireTenantAccess(c);
    } catch (thrown) {
      if (thrown instanceof TenantAccessError && WORKSPACE_REFUSAL_CODES.has(thrown.code)) {
        return respondToAccessError(c, thrown);
      }
      access = null;
    }

    const effectivePlan = access?.effectivePlan ?? 'free';
    const premiumOverride = access?.premiumOverride === true;
    // The pool this caller's completions are served from — the SAME `completionPoolAccess`
    // `/v1/chat/completions` routes on, so an unmetered caller (the plan usage-limit
    // exemption) and an API-wallet key are listed the funded pool they actually get.
    const funding = { apiBilled: access !== null && isApiBilled(access), unmetered: access !== null && isUnmeteredAccess(access) };
    const poolAccess = completionPoolAccess({ effectivePlan, premiumOverride }, funding);
    // What the caller may PICK (frontier, premium selection, platform-funded teachers): the
    // same override the gateway's premium gate reads (`entitledPremiumOverride`).
    const entitlementOverride = access ? entitledPremiumOverride(access) : false;
    // Premium override implies the Pro key path (same as in /v1/chat/completions).
    const { llmProduct: productName, isPro } = poolProduct(poolAccess);

    // Curated coding/tool-calling models the tenant's plan can actually reach —
    // the list a cloud-agent run should pick from (free tenants see only the free
    // coding models, Pro tenants also see the premium ones).
    const codingModels = codingModelsForPlan(poolAccess.effectivePlan, poolAccess.premiumOverride);
    // Stable funding category for searchable pickers. A paid tenant's `models`
    // contains both free and plan-funded entries, so clients cannot infer FREE
    // from the effective plan alone.
    const freeModels = modelPoolForPlan('free', false);

    // BYO: the tenant's connected providers drive an additional pinnable model set
    // (their own account serves them, $0 to us). Connecting a provider ALSO unlocks
    // model choice on the free plan — "LLM choices are based on the connected
    // providers." Resolved only for an authenticated tenant.
    // Keep the SUMMARIES (not just provider ids): a subscription-connected provider
    // serves a different model route than an api-key one, and only the summary carries
    // the auth type that decides which.
    const [byoProviderRows, openRouterConnections, modelSelections] = access
      ? await Promise.all([
          listTenantProviderKeys(c.env, access.tenantId),
          listOpenRouterConnections(c.env, access.tenantId),
          // A provider's selected models (1165) replace its static defaults in the picker,
          // so the list offers exactly what routing will try. Advisory: unreadable → defaults.
          listProviderModelSelections(c.env, access.tenantId).catch((error) => {
            reportCaughtError(error, { source: 'presentation/routes/llm/modelsRoutes.ts', operation: 'listProviderModelSelections', context: { tenantId: access.tenantId } });
            return {};
          }),
        ])
      : [[] as ProviderKeySummary[], [], {}];
    // Preserve the ONE mixed provider/connection precedence in the picker payload.
    // Appending every OpenRouter registration after every direct provider made the
    // prompt order disagree with the priority drawer whenever a connection was #1.
    const modelsByVendor = new Map<string, ReturnType<typeof byoModelsFor>>();
    for (const model of byoModelsFor(byoProviderRows, modelSelections)) {
      const listed = modelsByVendor.get(model.vendor);
      if (listed) listed.push(model); else modelsByVendor.set(model.vendor, [model]);
    }
    // A connection's models carry the OpenRouter catalog's window (the client's window-fit gate reads it); the
    // catalog is read only when a connection exists, and an id it does not know carries none.
    const connectionWindowOf = openRouterConnections.length > 0
      ? connectionModelWindows(await getCatalogCached(c.env))
      : () => undefined;
    const groups = [
      ...byoProviderRows.map((row) => ({
        priority: row.priority,
        tie: `provider:${row.provider}`,
        models: modelsByVendor.get(byoVendorIdFor(row.provider, row.authType)) ?? [],
      })),
      ...openRouterConnections.map((connection) => ({
        priority: connection.priority,
        tie: `openrouter:${connection.id}`,
        models: connectionModelRefs([connection]).map((id) => {
          const contextWindow = connectionWindowOf(id);
          return { id, vendor: 'openrouter', tier: 'REGISTERED', ...(contextWindow ? { contextWindow } : {}) };
        }),
      })),
    ].sort((a, b) => {
      const ar = a.priority ?? Number.POSITIVE_INFINITY;
      const br = b.priority ?? Number.POSITIVE_INFINITY;
      return ar === br ? a.tie.localeCompare(b.tie) : ar - br;
    });
    const byoModels = groups.flatMap((group) => group.models);
    // The wire shape stays a plain provider-id list (what every client reads).
    const byoProviders: string[] = [
      ...byoProviderRows.map((d) => d.provider),
      ...(openRouterConnections.length ? ['openrouter'] : []),
    ];
    // THE single frontier-access rule (superadmin || premium override or unmetered caller ||
    // connected BYO account || paid plan) — shared with every backend gate via evaluateFrontierAccess,
    // so the client's model-choice / frontier-teacher unlock matches the server exactly.
    // `access.isSuperadmin` is the DB-resolved flag (requireTenantAccess), so a superadmin
    // unlocks frontier even without a premium override or a connected account.
    const canUseFrontierModels = evaluateFrontierAccess({
      effectivePlan: parsePlan(effectivePlan),
      premiumOverride: entitlementOverride,
      isSuperadmin: access?.isSuperadmin === true,
      hasConnectedByoFrontier: byoProviders.length > 0,
    }).entitled;
    // `canChooseModel` is an alias kept for existing clients; it IS frontier access.
    const canChooseModel = canUseFrontierModels;

    // PREMIUM (any-paid-OpenRouter) selection — a STRICTER, separate rule from frontier
    // access: billing details and a validated card (superadmin / override bypass). The premium
    // model LIST is deliberately NOT inlined here: it is the whole paid OpenRouter
    // catalog (hundreds of ids) and is already served, read-through + edge cached, by
    // `GET /v1/catalog`. The picker loads it from there and filters, so this payload
    // stays bounded and there is one catalog source.
    const premiumAccess = evaluatePremiumModelAccess({
      effectivePlan: parsePlan(effectivePlan),
      premiumOverride: entitlementOverride,
      isSuperadmin: access?.isSuperadmin === true,
      cardValidated: access?.cardValidated === true,
    });
    // NOTE: the key is `premiumInfo`, NOT `premium` — `premium: true` is already the
    // superadmin premium-OVERRIDE flag on this payload (clients read `res.premium ===
    // true` to derive isPaid), so reusing it here would silently break that.
    const premiumInfo = {
      canUsePremiumModels: premiumAccess.entitled,
      premiumInfo: {
        entitled: premiumAccess.entitled,
        reason: premiumAccess.reason,
        ...(premiumAccess.unlock ? { unlock: premiumAccess.unlock } : {}),
        cardValidationStatus: access?.cardValidationStatus ?? 'none',
      },
    };

    // Frontier TEACHER options — the models eligible to distil into an Evermind. A
    // connected BYO account means teaching with THEIR OWN frontier models (a BYO-Anthropic
    // tenant teaches with Opus/Sonnet on their account, NOT a free `@cf/*`/qwen coder), so
    // their BYO models lead. The platform's premium coders are added ONLY when the PLATFORM
    // funds frontier (paid / override / unmetered / superadmin) — a free BYO tenant must not
    // teach on our premium pool for free. Empty when the tenant has no frontier access at all.
    const platformFundsFrontier = entitlementOverride || isPaidPlan(effectivePlan) || access?.isSuperadmin === true;
    const teacherModels = canUseFrontierModels
      ? Array.from(new Set([
          ...byoModels.map((m) => m.id),
          ...(platformFundsFrontier ? codingModelsForPlan(isPaidPlan(effectivePlan) ? effectivePlan : 'pro', true) : []),
        ]))
      : [];

    // Each vendor's CURRENT flagship ids (`{ anthropic: { agentic, chat }, … }`), read from
    // the vendor catalogs. A consumer pins a ROLE through this ("Anthropic's agentic
    // flagship") instead of copying a version string that goes stale on the next release.
    const flagships = Object.fromEntries(
      allVendorFlagships().map(({ vendor, agentic, chat }) => [vendor, { agentic, chat }]),
    );

    if (!proxyCanServe(c.env, isPro, { openRouterConnections })) {
      return c.json({
        configured: false,
        product: productName,
        effectivePlan,
        ...(premiumOverride ? { premium: true } : {}),
        models: [ROUTER_MODEL_ID, ...modelPoolForPlan(poolAccess.effectivePlan, poolAccess.premiumOverride)],
        freeModels,
        codingModels,
        teacherModels,
        canChooseModel,
        canUseFrontierModels,
        ...premiumInfo,
        byo: { providers: byoProviders, models: byoModels },
        flagships,
      });
    }

    const service = llmProxyForPlan(c.env, poolAccess.effectivePlan, poolAccess.premiumOverride);
    return c.json({
      configured: true,
      object: 'list',
      product: productName,
      effectivePlan,
      ...(premiumOverride ? { premium: true } : {}),
      data: [ROUTER_STATUS_ENTRY, ...(await service.status())],
      freeModels,
      codingModels,
      teacherModels,
      canChooseModel,
      canUseFrontierModels,
      ...premiumInfo,
      byo: { providers: byoProviders, models: byoModels },
      flagships,
    });
  });

  // Per-model availability/cooldown for each plan's pool — the `planPools` section of
  // THE health use case (application/health/platformHealth). Global pools, so no
  // tenant is needed; the `free`/`pro` arrays are the observability UI's contract.
  router.get('/v1/health', async (c) => c.json(await llmHealthReport(c.env as Env)));
}
