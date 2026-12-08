/**
 * Pure derivations from a tenant's connected providers / resolved credentials to the
 * gateway vendor ids they can serve — carved out of `tenantProviderKeyService`.
 */
import { supportsSubscription } from '@builderforce/model-catalog';
import { byoVendorIdFor, type LlmProvider, type ProviderAuthType } from './llmProviderCatalog';
import type {
  ProviderRouteSpec,
  ResolvedByoCredentials,
  TenantLlmCredentials,
} from './tenantCredentialTypes';

/** The gateway vendor ids a tenant can serve from their CONFIGURED provider rows —
 *  the catalog/picker view (what they connected), auth-type aware via
 *  {@link byoVendorIdFor}. For the DISPATCH view (what actually resolved this call)
 *  use {@link byoVendorIdsFromCredentials}. */
export function byoVendorIdsFromSummaries(summaries: readonly ProviderRouteSpec[]): Set<string> {
  return new Set(summaries.map((s) => byoVendorIdFor(s.provider, s.authType)));
}

/**
 * The gateway vendor ids a tenant can serve from their OWN connected account THIS call —
 * an api-key overlay per provider plus each connected subscription on its OAuth vendor.
 *
 * THE single source for: the BYO auto-seed (`byoAutoSeedModels`), the proxy's BYO
 * execution boundary (`LlmProxyService.connectedByoVendors`), the free-plan model-choice
 * gate, and the strict-pin gate — so what the gateway SEEDS can never name a vendor the
 * gateway then FILTERS OUT.
 */
/**
 * THE list of providers that can be connected as a consumer SUBSCRIPTION (OAuth), and how to
 * tell whether that subscription resolved on a given credential set.
 *
 * One list, four readers (`resolvedAuthTypeFor`, `byoVendorIdsFromCredentials`,
 * `providersFromCredentials`, and the `unsupported-auth` classification in
 * {@link resolveTenantLlmCredentials}). Each reader used to re-spell the same three
 * `provider === … && creds.<field>` lines, so wiring a FOURTH OAuth provider meant finding
 * every copy — and the copy that got missed would silently drop that tenant's subscription.
 */
const OAUTH_RESOLVERS: ReadonlyArray<{
  provider: LlmProvider;
  resolved: (creds: ResolvedByoCredentials) => boolean;
}> = [
  { provider: 'anthropic', resolved: (creds) => Boolean(creds.anthropicOAuthToken) },
  { provider: 'openai', resolved: (creds) => Boolean(creds.openaiCodexAuth) },
  { provider: 'xai', resolved: (creds) => Boolean(creds.xaiOAuthToken) },
];

/** Providers a tenant can connect as an OAuth subscription. A row stored `auth_type='oauth'`
 *  for anything else has no resolver and can never produce a credential — see
 *  {@link ByoUnresolvedReason}'s `unsupported-auth`. */
export const OAUTH_CAPABLE_PROVIDERS: ReadonlySet<LlmProvider> = new Set(OAUTH_RESOLVERS.map((r) => r.provider));

/** How a provider authenticates in a RESOLVED credential set — `oauth` when its
 *  subscription token resolved this call, `api_key` otherwise. Pair with
 *  {@link byoVendorIdFor} when you need the dispatch vendor for ONE provider. */
export function resolvedAuthTypeFor(provider: LlmProvider, creds: ResolvedByoCredentials): ProviderAuthType {
  const entry = OAUTH_RESOLVERS.find((r) => r.provider === provider);
  return entry?.resolved(creds) ? 'oauth' : 'api_key';
}

export function byoVendorIdsFromCredentials(creds: ResolvedByoCredentials): Set<string> {
  const set = new Set<string>();
  const keys = creds.vendorKeys ?? {};
  for (const p of Object.keys(keys) as LlmProvider[]) {
    if (keys[p]) set.add(byoVendorIdFor(p, 'api_key'));
  }
  for (const { provider, resolved } of OAUTH_RESOLVERS) {
    if (resolved(creds)) set.add(byoVendorIdFor(provider, 'oauth'));
  }
  return set;
}

/**
 * The connected vendors whose credential THIS call is a consumer SUBSCRIPTION — one quota
 * every model on the account draws on, so a 429 on one model is the whole account's
 * (`vendors/accountFailure.ts`). An API key is not: providers meter its limits per model.
 *
 * Derived from the same provider data as {@link byoVendorIdsFromCredentials}: every
 * subscription that resolved on its OAuth slot ({@link OAUTH_RESOLVERS} — Claude on
 * `anthropic`, ChatGPT on `openai-codex`, SuperGrok on `xai-oauth`), plus a provider that
 * offers a subscription (`supportsSubscription`) but has no OAuth slot of its own — its
 * subscription is delivered in its key slot (Kimi Code: `resolveKimiOAuthResolution`), so
 * its key IS the subscription. An Anthropic API key is never in the set.
 */
export function subscriptionVendorIdsFromCredentials(creds: ResolvedByoCredentials): Set<string> {
  const set = new Set<string>();
  for (const { provider, resolved } of OAUTH_RESOLVERS) {
    if (resolved(creds)) set.add(byoVendorIdFor(provider, 'oauth'));
  }
  const keys = creds.vendorKeys ?? {};
  for (const p of Object.keys(keys) as LlmProvider[]) {
    if (keys[p] && supportsSubscription(p) && !OAUTH_CAPABLE_PROVIDERS.has(p)) set.add(byoVendorIdFor(p, 'api_key'));
  }
  return set;
}

/** The connected providers implied by a resolved credential set — the api-keys
 *  present plus every live subscription. */
export function providersFromCredentials(creds: TenantLlmCredentials): LlmProvider[] {
  const set = new Set<LlmProvider>((Object.keys(creds.vendorKeys) as LlmProvider[]).filter((p) => creds.vendorKeys[p]));
  for (const { provider, resolved } of OAUTH_RESOLVERS) {
    if (resolved(creds)) set.add(provider);
  }
  return [...set];
}

/**
 * The tenant's connected providers as ordered GATEWAY VENDOR IDS (most-preferred
 * first) — the precedence {@link byoAutoSeedModels} sorts its flagship seeds by.
 * Providers the tenant RANKED come first in their priority order; providers they
 * left at the DEFAULT (priority `null`) follow, in stable input order — they are
 * still connected accounts the tenant can use, so they stay IN the precedence,
 * just after the ranked ones. Maps each provider → its DISPATCH vendor id via
 * {@link byoVendorIdFor} ('google' → 'googleai', an OAuth xAI → 'xai-oauth') so the
 * ids line up with `vendorForModel(flagship)` — otherwise the tenant's chosen order
 * silently ranks every subscription-connected provider last.
 *
 * Why the un-ranked ones must appear at all: a tenant who ranks their Grok #1 and
 * leaves Kimi at the default reads "order your providers" as "Grok first, then
 * Kimi". Dropping the un-ranked Kimi from the list is not neutral — to
 * `byoAutoSeedModels`'s comparator an ABSENT vendor is "the tenant ranked it
 * nowhere", while a LAST-ranked one is "the tenant put it after everything they
 * ranked above it". Both sort ahead of tier, but only the absent vendor leaves the
 * comparison at rank N vs rank N (a tie) where the higher catalog TIER decides —
 * and Kimi's flagship is a ULTRA-tier model that outranks Grok's on tier alone.
 * So an excluded default-priority Kimi leads the seed over a ranked Grok: the
 * "always Kimi" report. Including it after the ranked ones makes the tenant's
 * stated order (Grok before Kimi) win over tier, which is the contract.
 */
export function byoVendorPriorityOrder(summaries: readonly ProviderRouteSpec[]): string[] {
  return summaries
    .filter((s) => s.priority !== null)
    .map((s) => byoVendorIdFor(s.provider, s.authType))
    .concat(
      summaries
        .filter((s) => s.priority === null)
        .map((s) => byoVendorIdFor(s.provider, s.authType)),
    );
}

/** The connected providers a tenant has CONFIGURED but that could NOT be resolved to a
 *  usable credential this call (expired/revoked/undecryptable) — the difference between
 *  what they connected and what actually served. Empty when every configured provider
 *  resolved (or none is configured). */
export function unresolvedProviders(creds: TenantLlmCredentials): LlmProvider[] {
  const usable = new Set(providersFromCredentials(creds));
  return creds.configuredProviders.filter((p) => !usable.has(p));
}
