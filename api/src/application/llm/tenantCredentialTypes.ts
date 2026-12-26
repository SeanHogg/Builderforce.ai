/**
 * The shapes a tenant's BYO LLM credentials take once resolved — carved out of
 * `tenantProviderKeyService` so the resolvers, the derivations and the writers can
 * all name them without importing each other. Types only: no runtime code.
 */
import type { AnthropicOAuthTokens } from './anthropicOAuth';
import type { OpenAICodexOAuthTokens } from './openaiCodexOAuth';
import type { XaiOAuthTokens } from './xaiOAuth';
import type { KimiOAuthTokens } from './kimiOAuth';
import type { OpenRouterConnection } from './openRouterConnectionService';
import type { LlmProvider, ProviderAuthType } from './llmProviderCatalog';

/** A tenant's resolved BYO API keys keyed by provider (decrypted, api_key mode
 *  only — the Anthropic subscription/OAuth token is resolved separately). Passed
 *  into the LLM proxy so vendorEnv overlays them onto the operator env and marks
 *  the vendor tenant-funded (byo). */
export type TenantVendorKeys = Partial<Record<LlmProvider, string>>;

/** A tenant's resolved Anthropic credential — discriminated by auth type. */
export type AnthropicAuth =
  | { mode: 'api_key'; key: string }
  | { mode: 'oauth'; accessToken: string };

/** One configured provider + how it authenticates (no secrets). */
/**
 * The subset of a stored credential that ROUTING derives from: which provider, how
 * it authenticates, and where the owner ranked it.
 *
 * Segregated from {@link ProviderKeySummary} because the pure derivations
 * (`byoModelsFor`, `byoVendorPriorityOrder`, `byoVendorIdsFromSummaries`) answer
 * "which models/vendors does this connection reach" and have no business knowing a
 * credential's surrogate identity. Keeping them on the narrow type also means a test
 * or a probe can describe a hypothetical connection without inventing a uuid for a
 * row that does not exist.
 */
export interface ProviderRouteSpec {
  provider: LlmProvider;
  authType: ProviderAuthType;
  /** Tenant-set BYO precedence — LOWER = tried FIRST. `null` = unset. */
  priority: number | null;
}

export interface ProviderKeySummary extends ProviderRouteSpec {
  /** Surrogate identity of THIS key instance (0953) — re-minted on every rotation,
   *  so it names the credential that actually paid rather than the slot it sits in.
   *  Stamped onto usage rows as `llm_usage_log.byo_credential_id`. */
  id: string;
}

/** Just the resolved-credential fields the BYO vendor-id derivation needs — so the
 *  proxy (which holds the fields, not a credentials object) shares the one helper. */
export interface ResolvedByoCredentials {
  anthropicOAuthToken?: string | null;
  openaiCodexAuth?: { accessToken: string; accountId: string } | null;
  xaiOAuthToken?: string | null;
  vendorKeys?: TenantVendorKeys | null;
}

/**
 * What any subscription connect stores. Named because the connect flow, the
 * storage call and the resolvers all need to agree on it, and an inline union
 * repeated at three call sites is how a fourth provider gets forgotten at one.
 */
export type SubscriptionOAuthTokens = AnthropicOAuthTokens | OpenAICodexOAuthTokens | XaiOAuthTokens | KimiOAuthTokens;

/**
 * Why a CONNECTED provider (a stored credential row exists) could NOT be resolved to a
 * usable credential this call — surfaced so a "should have used my own account" run is
 * actionable, not a silent shared-pool degrade:
 *   • `revoked`         — the OAuth refresh returned 401/403; the token is dead → reconnect.
 *   • `expired`         — past real expiry and the refresh failed transiently (retryable).
 *   • `undecryptable`   — the stored blob won't decrypt/parse (key rotation / corruption).
 *   • `unsupported-auth`— the row is stored `auth_type='oauth'` for a provider that has no
 *                         OAuth resolver ({@link OAUTH_CAPABLE_PROVIDERS}), so it can never
 *                         resolve however intact the blob is → re-enter it as an API key.
 *                         Distinct from `undecryptable` on purpose: that one sends the owner
 *                         to re-save a credential that was never the problem.
 *   • `other-workspace` — NOT connected in THIS tenant, but the SAME user has it connected
 *                         under a DIFFERENT workspace they belong to (a tenant mismatch —
 *                         they connected it somewhere else). Detected separately, per-user.
 *   • `host_not_trusted`— the credential resolved, but its provider is reachable only through
 *                         an agent host and the online ones were registered by neither a
 *                         manager nor the caller (`egressHosts.ts`), so it was skipped.
 */
export type ByoUnresolvedReason = 'revoked' | 'expired' | 'undecryptable' | 'unsupported-auth' | 'other-workspace' | 'lookup_failed' | 'host_not_trusted';

/** Result of resolving a tenant's Anthropic credential: the usable auth (or null) plus,
 *  when a credential ROW exists but couldn't be used, WHY. `reason` is undefined both when
 *  it resolved fine and when nothing is connected (no row) — only set on a real failure. */
export interface AnthropicResolution {
  auth: AnthropicAuth | null;
  reason?: ByoUnresolvedReason;
}

export interface OpenAICodexResolution {
  auth: { accessToken: string; accountId: string } | null;
  reason?: ByoUnresolvedReason;
}

export interface XaiOAuthResolution { token: string | null; reason?: ByoUnresolvedReason }

export interface KimiOAuthResolution {
  token: string | null;
  reason?: ByoUnresolvedReason;
  /** The token's absolute expiry (epoch ms) when one resolved — the local-credential
   *  route hands it to the client so the client knows when to ask again. */
  expires?: number;
}

/** A tenant's full LLM credential set, resolved together for the completion path:
 *  the Anthropic subscription token (OAuth, auto-refreshed) AND the BYO api-keys
 *  (OpenAI/Google/Anthropic). */
export interface TenantLlmCredentials {
  anthropicOAuthToken: string | null;
  openaiCodexAuth?: { accessToken: string; accountId: string } | null;
  xaiOAuthToken?: string | null;
  vendorKeys: TenantVendorKeys;
  /** Every provider the tenant has a stored credential ROW for — regardless of whether
   *  it could be RESOLVED this call. A provider that is `configured` but absent from the
   *  resolved token/keys is "connected but unusable" (expired subscription whose refresh
   *  failed, an undecryptable key, or a credential stored under a different tenant) — the
   *  gateway surfaces that so a BYO turn that degraded to the shared pool is never SILENT.
   *  See {@link providersFromCredentials} for the resolved (usable) set. */
  configuredProviders: LlmProvider[];
  /** For each CONFIGURED-but-UNRESOLVED provider, WHY it couldn't be used this call
   *  ({@link ByoUnresolvedReason}) — so the gateway can surface an actionable message
   *  ("token revoked — reconnect" vs "transient — retry") instead of a bare provider id.
   *  Only populated for a provider that has a row but produced no usable credential. */
  unresolvedReasons: Partial<Record<LlmProvider, ByoUnresolvedReason>>;
  /** Tenant-set BYO precedence as ordered gateway vendor ids (most-preferred first) —
   *  the order the auto-select cloud pin leads its connected flagships by (empty when
   *  no precedence is set → catalog-tier ordering). See {@link byoVendorPriorityOrder}. */
  vendorPriority: string[];
  /** Gateway vendor ids whose underlying tenant account is currently KNOWN-BROKEN —
   *  a 401/403/out-of-budget recorded by {@link providerAuthAlerts} for THIS tenant.
   *  Threaded into routing's `demotedVendors` so a rejected account stops LEADING the
   *  BYO seed: without it a workspace with two connected providers burns an upstream
   *  attempt on the dead one on every single request until the owner notices.
   *  DEMOTED, never removed — a `capacity` alert self-heals when the billing period
   *  rolls over, and removal would silently change the funding source to our pool.
   *  Absent/empty for the overwhelming majority of tenants — optional for the same
   *  reason `providerPriorities` is: it is an advisory ROUTING ORDER hint, so a
   *  hand-built credentials object in a test or a degraded path that omits it must
   *  keep working (it just doesn't demote), never fail to compile. */
  alertedVendors?: string[];
  /** Provider ranks with their original shared integer positions preserved, so
   * OpenRouter connections can interleave with them in one routing seed. */
  providerPriorities?: Array<{ vendor: string; priority: number | null }>;
  /** The tenant's OpenRouter CONNECTIONS (0382), most-preferred first — named model sets
   *  routed through our gateway. Distinct from the provider rows above because a connection
   *  contributes an OPERATOR-CHOSEN list of ids, not one implicit frontier flagship. Empty
   *  for the overwhelming majority of tenants, and cached, so this costs nothing to carry.
   *  See {@link openRouterConnectionService}. */
  openRouterConnections?: OpenRouterConnection[];
  /** Bare OpenRouter model id → the tenant's OWN OpenRouter key, for connections that bound
   *  one. Threaded to the vendor so it resolves a PER-MODEL key: two connections may carry
   *  two different OpenRouter accounts, and a single request-wide key would bill the wrong
   *  one. Empty when no connection is keyed (then everything rides the operator key). */
  openRouterModelKeys?: Record<string, string>;
  /** Every tenant-REGISTERED model ref — the OpenRouter connections' refs plus each
   *  connected provider's selected models (1165). Each is a deliberate pick on the
   *  tenant's own list, so it is a valid explicit pin even outside the curated catalog. */
  registeredModels?: string[];
  /** Registered model that currently leads the shared provider/connection rank. */
  preferredOpenRouterModel?: string;
  /** Each connected vendor's SELECTED models as tenant-keyed refs, keyed by dispatch
   *  vendor (see `byoSelectedModelRefs`). A vendor present here seeds with its selection
   *  instead of its default flagship; absent/empty changes nothing. */
  byoSelectedModels?: Record<string, string[]>;
}
