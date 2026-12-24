/**
 * `buildCandidateChain` — step 3 of the gateway's candidate composition (split out of
 * `proxySeed.ts`, which composes the seed and prefetches its cooldowns): free twins folded
 * into the seed, then the free-capped cascade, cooldown-filtered, with the BYO execution
 * boundary applied (the tenant's own promoted models, `tenantSeedRows.ts`, stay inside it)
 * and each owner-served vendor capped at `OWNER_SERVED_VENDOR_ATTEMPT_CAP` models.
 */
import { tierForModel, vendorForModel, type VendorId } from './vendors';
import { capOwnerServedPerVendor } from './ownerServedCap';
import { composeFreeCappedCascade, buildCooldownPredicate } from './cascadeComposer';
import { preferFreeTwins } from './freeTier';
import type { ProxyRuntime } from './proxyConfig';

/** Round-robin cursor (per-isolate). Boxed in an object so it can be shared
 *  by reference with `composeFreeCappedCascade` — the helper increments it
 *  in place, so chat and image cascades both contribute to the same rotation
 *  on a single Worker isolate (no contention, just a counter). */
const chatRequestCursor: { value: number } = { value: 0 };

/** How the free cap classifies an owner-served model: any non-FREE tier (see
 *  `buildCandidateChain`). Only the FREE-vs-not split is read there. */
const OWNER_SERVED_TIER = 'STANDARD' as const;

type ChainRuntime = Pick<ProxyRuntime, 'cfg' | 'funding'>;

/**
 * Compose the candidate chain for one request via the shared
 * `composeFreeCappedCascade` helper.
 *
 * Per-model cooldown excludes specific models that recently failed. Per-vendor
 * cooldown is the wider net: when one upstream key is globally throttled
 * (e.g. all OpenRouter free-tier 429s), the vendor itself is cooled and we
 * skip every model owned by that vendor in one pass — instead of walking
 * many models on the saturated key one 429 at a time. See
 * `maybeTripVendorCooldown` in cooldownStore.ts for the trip conditions.
 *
 * The FREE cap is the headline guarantee: regardless of how saturated the
 * upstream free pool is, every cascade tries at most 2 free models before
 * falling through to the premium fallback — so callers always see a
 * successful response instead of `cascade-exhausted` 429s.
 */
export function buildCandidateChain(
  { cfg, funding }: ChainRuntime,
  seed: readonly string[],
  cooledSet: Set<string>,
  cooledVendors: Set<VendorId>,
  pinnedModel?: string,
  head?: readonly string[],
  ownTenantModels?: ReadonlySet<string>,
): string[] {
  const isUnavailable = buildCooldownPredicate({
    cooledModels:  cooledSet,
    cooledVendors,
    vendorOf:      vendorForModel,
    ...(pinnedModel !== undefined ? { pinnedModel } : {}),
  });
  const ownerServed = (m: string) => funding.isOwnerServedModel(m);
  // Same model, cheaper vendor first (`freeTier.ts`): a paid seed entry with a free twin
  // gets the twin directly ahead of it. Folded into the SEED, before the cascade, so a
  // FREE twin counts against `freeBudget` like any FREE model and the paid original stays
  // behind it. Never under the BYO boundary: there the chain is the tenant's own accounts
  // in the tenant's own order, and "free" (free to the operator) does not apply.
  const twinSeed = funding.byoStrict ? seed : preferFreeTwins(seed, isUnavailable, ownerServed);
  const candidates = composeFreeCappedCascade({
    seed: twinSeed,
    ...(head && head.length ? { head } : {}),
    premiumFallback: funding.premiumFallback,
    freeBudget: cfg.freeBudget,
    // The free cap protects the OPERATOR's free pool. A model the tenant serves from their
    // own account is not part of it, even when the catalog tags it FREE (a connected Ollama
    // Cloud key), so it is never capped out — it keeps its seed position with the paid ones.
    tierOf: (m) => (ownerServed(m) ? OWNER_SERVED_TIER : tierForModel(m)),
    isUnavailable,
    cursor: chatRequestCursor,
  });
  // BYO is an execution boundary, not merely a preference. Once at least one
  // tenant credential resolves, remove every shared/operator-funded vendor from
  // the chain. Multiple connected providers may still fail over among themselves.
  // The tenant's own promoted model is theirs too (`tenantSeedRows.ts`), so it stays.
  const bounded = funding.byoStrict
    ? candidates.filter((model) =>
        funding.connectedByoVendors.has(vendorForModel(model))
        || cfg.openRouterConnectionModels.has(model)
        || !!ownTenantModels?.has(model))
    : candidates;
  // Owner-served models answer to no cooldown and no free cap, so a down connected
  // vendor is bounded HERE — in strict and non-strict chains alike.
  return capOwnerServedPerVendor(bounded, ownerServed);
}
