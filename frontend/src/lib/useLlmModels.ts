import { isPaidPlan } from '@builderforce/spend-contract';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { byoVendorLabel, perMillionUsd, productForPlan, type ChatModelOptions, type ModelIdentityContext } from '@seanhogg/builderforce-brain-ui';
import { gatewayCanChooseModel, gatewayPlanIsPaid, gatewayPlanModels } from '@seanhogg/builderforce-brain-embedded';
import { llmApi, tenantModelApi, type ByoModel, type PremiumModelInfo } from './builderforceApi';
import type { TenantModel } from './tenantModelTypes';
import { getPremiumModelCatalog, type ModelRecord } from './modelCatalog';
import { getStoredTenantToken } from './auth';
import { LLM_MODELS_CACHE_KEY } from './llmModelWindow';
import { getOrSetClientCached, invalidateClientCache, readClientCached } from '@/infrastructure/http/readThrough';
import { useClientCacheEpoch } from '@/infrastructure/http/useClientCacheEpoch';

/**
 * Shared loader for the gateway model list. `models` is the full plan pool;
 * `codingModels` is the curated tool-calling + coding subset (what a cloud-agent
 * run / an agent's base model should pick from); `tenantModels` is the tenant's
 * own named "LLM" configs (migration 0211), selectable anywhere by their
 * `tenant_model:<slug>` ref. One source for every consumer — the run picker, the
 * cloud-agent form, AND the Designer Brain — so they never present different lists.
 *
 * Module-level promise cache: the endpoints are hit once per session and tab and shared across
 * every mount, instead of each component re-fetching the same stable lists.
 */
export interface LlmModelLists {
  models: string[];
  /** Free subset of `models`, supplied by the gateway so paid-plan clients do
   * not have to guess a model's funding tier from its id. */
  freeModels: string[];
  codingModels: string[];
  /** Models eligible to be a FRONTIER TEACHER (distil into an Evermind): the tenant's
   *  OWN connected BYO frontier models FIRST (a BYO-Anthropic tenant teaches with
   *  Opus/Sonnet on their account), plus the platform's premium coders when the platform
   *  funds frontier (paid/override/superadmin). Empty when the tenant has no frontier
   *  access. Use THIS for the teacher picker — NOT `codingModels` (the plan pool, which
   *  is free coders on the free plan). */
  teacherModels: string[];
  /** The tenant's named model configs ("LLMs"). */
  tenantModels: TenantModel[];
  /** True when the tenant is on a paid plan (Pro/Teams) or has a premium override.
   *  Kept for callers that specifically mean "is on a paid plan". For the model
   *  picker gate use {@link canChooseModel} instead (BYO also unlocks choice). */
  isPaid: boolean;
  /** Pinnable models the tenant's connected providers (BYO) can serve, as
   *  `<vendor>/<id>` refs — the model choices follow the connected providers. */
  byoModels: string[];
  /** The tenant's connected provider keys ('anthropic', 'openai', …). Empty ⇒ every
   *  turn is funded by the plan allowance rather than the tenant's own account. */
  byoProviders: string[];
  /** The vendor-tagged model surface the shared `classifyModelFunding` reads to say
   *  WHICH purse funds a model. Built once here rather than reconstructed per caller:
   *  {@link byoModels} flattens away the vendor, so a consumer that needs funding
   *  attribution would otherwise have to re-fetch `/llm/v1/models` for the same data
   *  this cache already holds. */
  fundingSurface: { data: Array<{ id: string }>; byo: { models: ByoModel[] } };
  /** True when the tenant may pick a model at all: a paid plan OR at least one
   *  connected provider (BYO). The authoritative gate the server enforces in
   *  `pickCloudModel` / the strict-pin gate — this is the UI mirror. */
  canChooseModel: boolean;
  /** True when the tenant may use FRONTIER / premium models (teach/distil from a top
   *  model, pick a premium model): superadmin OR premium override OR a connected BYO
   *  account OR a paid plan. The single server rule (`evaluateFrontierAccess`) — use
   *  THIS (not `isPaid`) for any "requires a paid plan to use a frontier model" gate,
   *  so a superadmin or a BYO tenant is never shown a false paywall. */
  canUseFrontierModels: boolean;
  /** True when the tenant may select ANY paid OpenRouter model (billed at OpenRouter
   *  cost + a flat 1¢/request). STRICTER than {@link canUseFrontierModels}: it needs
   *  billing details and a validated card, because premium routes on Builderforce's
   *  metered key rather than the tenant's own. Subscription tier is independent. */
  canUsePremiumModels: boolean;
  /** Why premium is (un)available + the card-validation unlock step
   *  + the per-request surcharge. Undefined only on an older/failed payload. */
  premiumInfo?: PremiumModelInfo;
  /** The paid OpenRouter models premium unlocks, cheapest-first. Loaded from the cached
   *  public catalog ONLY when the tenant is entitled — an un-entitled tenant never pays
   *  for a fetch it can't use. Empty until then. */
  premiumModels: ModelRecord[];
}

const EMPTY: LlmModelLists = { models: [], freeModels: [], codingModels: [], teacherModels: [], tenantModels: [], isPaid: false, byoModels: [], byoProviders: [], fundingSurface: { data: [], byo: { models: [] } }, canChooseModel: false, canUseFrontierModels: false, canUsePremiumModels: false, premiumModels: [] };

/** The shared, module-cached lists as a promise — for non-React callers (the stream's failover policy). */
export { load as loadLlmModels };

function load(): Promise<LlmModelLists> {
  const cached = readClientCached<LlmModelLists>(LLM_MODELS_CACHE_KEY);
  if (cached) return Promise.resolve(cached);
  // The local Creation Canvas is intentionally usable by guests. It mounts this
  // shared picker too, but tenant model/catalog endpoints require a workspace JWT.
  // Do not manufacture noisy 401 support tickets for an expected guest session;
  // guest inference chooses its model server-side.
  if (!getStoredTenantToken()) return Promise.resolve(EMPTY);
  return getOrSetClientCached(LLM_MODELS_CACHE_KEY, () => Promise.all([
      llmApi.models(),
      // Tenant models are tenant-scoped + optional; a failure must not block the pool.
      tenantModelApi.list().then((r) => r.models).catch(() => [] as TenantModel[]),
    ])
      .then(async ([res, tenantModels]) => {
        // The ONE reading of the payload every client shares (brain-embedded `gatewayModels`).
        const models = gatewayPlanModels(res);
        const isPaid = gatewayPlanIsPaid(res);
        const byoModels = res.byo?.models.map((m) => m.id) ?? [];
        const byoProviders = res.byo?.providers ?? [];
        // Keep the vendor-tagged shape the funding classifier needs (see the field doc).
        const fundingSurface = {
          data: models.map((id) => ({ id })),
          byo: { models: res.byo?.models ?? [] },
        };
        // Server sends canChooseModel; the shared rule supplies the older-payload fallback.
        const canChooseModel = gatewayCanChooseModel(res);
        // Frontier access = the server's unified rule (superadmin || override || BYO ||
        // paid). Falls back to canChooseModel for older payloads (which already folds
        // BYO + paid; only the direct-superadmin case is newly server-side).
        const canUseFrontierModels = res.canUseFrontierModels ?? canChooseModel;
        // Teacher-eligible frontier models. Older payloads (no teacherModels) fall back to
        // BYO models ∪ coding pool so a BYO tenant still sees their own frontier models.
        const teacherModels = res.teacherModels
          ?? (canUseFrontierModels ? Array.from(new Set([...byoModels, ...(res.codingModels ?? [])])) : []);
        // Premium (any-paid-OpenRouter) selection. Older payloads have no flag → false
        // (never assume entitlement, or the picker offers models the gateway 402s).
        const canUsePremiumModels = res.canUsePremiumModels === true;
        // Only fetch the premium catalog for an entitled tenant. It's the cached public
        // catalog, so this is one shared request — and skipped entirely for everyone else.
        const premiumModels = canUsePremiumModels
          ? await getPremiumModelCatalog(models).catch(() => [] as ModelRecord[])
          : [];
        const value: LlmModelLists = {
          models, freeModels: res.freeModels ?? (!isPaidPlan(res.effectivePlan) ? models : []), codingModels: res.codingModels ?? [], teacherModels, tenantModels,
          isPaid, byoModels, byoProviders, fundingSurface, canChooseModel, canUseFrontierModels,
          canUsePremiumModels,
          ...(res.premiumInfo ? { premiumInfo: res.premiumInfo } : {}),
          premiumModels,
        };
        return value;
      })
      .catch(() => EMPTY));
}

/** Drop the module cache so the next mount re-fetches (call after creating/editing
 *  a tenant model, so freshly-saved "LLMs" show up in every picker). */
export function invalidateLlmModels(): void {
  invalidateClientCache(LLM_MODELS_CACHE_KEY);
}

export function useLlmModels(): LlmModelLists {
  const epoch = useClientCacheEpoch();
  const [held, setHeld] = useState(() => ({ epoch, lists: readClientCached<LlmModelLists>(LLM_MODELS_CACHE_KEY) ?? EMPTY }));
  useEffect(() => {
    let alive = true;
    load().then((lists) => { if (alive) setHeld((was) => (was.epoch === epoch && was.lists === lists ? was : { epoch, lists })); });
    return () => { alive = false; };
  }, [epoch]);
  // Lists read in another session are not this one's, from the very render of the switch.
  return held.epoch === epoch ? held.lists : EMPTY;
}

/**
 * WHO IS READING, for every surface that names a model: which routing product funds
 * their turns ("Builderforce Free" / "Builderforce PRO") and whether the gateway would
 * accept a pin from them.
 *
 * ONE definition, because the same fact drives three separate decisions that must never
 * disagree: whether the `/` menu offers a model list, what the composer calls the model
 * in use, and what the per-reply provenance chip names. A free / anonymous viewer is on
 * the product and is told so; a paid or BYO tenant owns the choice and sees real ids.
 */
export function useModelIdentity(): ModelIdentityContext {
  const lists = useLlmModels();
  return useMemo(
    () => ({ product: productForPlan(lists.isPaid), canChoose: lists.canChooseModel }),
    [lists.isPaid, lists.canChooseModel],
  );
}

/**
 * The composer's model surface, grouped by WHO PAYS — the exact shape the shared
 * `/` options menu consumes. Every chat surface (Brain panel, Creation Canvas)
 * reads it from here, so no two composers can offer different lists or price the
 * same premium model differently.
 */
export function useChatModelOptions(): { options: ChatModelOptions; identity: ModelIdentityContext } {
  const lists = useLlmModels();
  const identity = useModelIdentity();
  const t = useTranslations('chatInput');
  // The two funding lines that carry per-row values (the vendor billed, the metered
  // price) are formatted HERE, through next-intl, and ride each row's `cost` — the
  // menu's own label defaults only cover rows a host does not price itself.
  return useMemo(() => ({
    options: {
      configured: lists.tenantModels.map((model) => ({
        id: model.ref, label: model.name, ...(model.unavailableReason ? { unavailable: t('localReasonArchitecture') } : {}),
      })),
      // `byoVendorLabel` is the SHARED vendor map, so a connected account reads the same
      // ('Kimi Code', not 'kimi-code') here, in the editor composer, and in its QuickPick.
      byo: lists.fundingSurface.byo.models.map(({ id, vendor }) => ({ id, vendor, cost: t('byoDetail', { vendor: byoVendorLabel(vendor) }) })),
      free: lists.freeModels,
      plan: lists.models,
      paid: lists.premiumModels.map((model) => ({
        id: model.id,
        cost: t('paidCostDetail', { input: perMillionUsd(model.pricing.prompt), output: perMillionUsd(model.pricing.completion) }),
      })),
    },
    identity,
  }), [lists, t, identity]);
}
