/**
 * BYO LLM provider keys — a tenant stores its own vendor credential so the
 * gateway can proxy model calls with the tenant's auth and meter usage.
 *
 * Two credential shapes per provider, discriminated by the `auth_type` column
 * (migration 0198):
 *   • api_key — a static key (e.g. `sk-ant-…`); `key_enc` is the encrypted key.
 *   • oauth   — a connected Claude Pro/Max SUBSCRIPTION; `key_enc` is an encrypted
 *               JSON blob `{access, refresh, expires}`. The gateway calls Anthropic
 *               with `Authorization: Bearer` + the oauth beta header instead of
 *               `x-api-key`. POLICY: a subscription token is the tenant's OWN
 *               personal credential — never resold/shared across tenants.
 *
 * Nothing plaintext leaves the setters/getters: secrets are encrypted at rest with
 * AES-GCM via the MFA storage helpers (v2 scheme — PBKDF2 with a PER-TENANT salt, keyed
 * off `CREDENTIAL_ENCRYPTION_SECRET`; old rows dual-read via `env.JWT_SECRET` and upgrade
 * in place on their next write). Backed by `tenant_llm_provider_keys` (migrations 0088 +
 * 0198), queried through the Drizzle query builder (`tenantLlmProviderKeys`).
 *
 * THIS MODULE IS NOW A BARREL. Each use case lives in its own module and is re-exported
 * here so every existing importer (and every `vi.mock` of this path) is unchanged:
 *   • `tenantCredentialTypes`            — the resolved-credential shapes
 *   • `byoVendorDerivation`              — pure provider/credential → vendor-id derivations
 *   • `byoUnresolvedHeader`              — the `x-builderforce-byo-unresolved` encoder
 *   • `tenantProviderKeyStore`           — set / rank / delete writes
 *   • `resolveAnthropicCredential`       — Anthropic key / Claude subscription
 *   • `resolveSubscriptionOAuth`         — ChatGPT/Codex, SuperGrok, Kimi Code
 *   • `resolveTenantVendorKeys`          — decrypted api-key overlay
 *   • `resolveTenantLlmCredentials`      — the whole credential set for the completion path
 *   • `listTenantProviderKeys`           — configured providers, precedence-ordered
 *   • `providersConnectedInOtherWorkspaces` — cross-workspace detection
 *
 * The provider catalog (which providers exist, which vendor each dispatches on) lives
 * in the LEAF `llmProviderCatalog`; re-exported so there is still one definition of each.
 */
export {
  SUPPORTED_PROVIDERS,
  PROVIDER_VENDOR_MAP,
  isSupportedProvider,
  byoVendorIdFor,
  type LlmProvider,
  type ProviderAuthType,
} from './llmProviderCatalog';

export type {
  TenantVendorKeys,
  AnthropicAuth,
  ProviderRouteSpec,
  ProviderKeySummary,
  SubscriptionOAuthTokens,
  ByoUnresolvedReason,
  AnthropicResolution,
  TenantLlmCredentials,
} from './tenantCredentialTypes';

export {
  byoVendorIdsFromSummaries,
  OAUTH_CAPABLE_PROVIDERS,
  resolvedAuthTypeFor,
  byoVendorIdsFromCredentials,
  subscriptionVendorIdsFromCredentials,
  providersFromCredentials,
  byoVendorPriorityOrder,
  unresolvedProviders,
} from './byoVendorDerivation';
export { formatByoUnresolvedHeader } from './byoUnresolvedHeader';
export {
  setTenantProviderKey,
  setTenantProviderOAuth,
  setTenantProviderPriorityRanks,
  deleteTenantProviderKey,
} from './tenantProviderKeyStore';
export {
  resolveAnthropicResolution,
  resolveAnthropicAuth,
  resolveAnthropicOAuthToken,
} from './resolveAnthropicCredential';
export {
  resolveOpenAICodexResolution,
  resolveXaiOAuthResolution,
  resolveKimiOAuthResolution,
} from './resolveSubscriptionOAuth';
export { resolveTenantVendorKeys } from './resolveTenantVendorKeys';
export { resolveTenantLlmCredentials } from './resolveTenantLlmCredentials';
export { listTenantProviderKeys } from './listTenantProviderKeys';
export { providersConnectedInOtherWorkspaces } from './providersConnectedInOtherWorkspaces';
