/**
 * Resolve a tenant's Anthropic credential (api key or Claude subscription) — carved out
 * of `tenantProviderKeyService`.
 */
import type { HonoEnv } from '../../env';
import { decryptSecretFromStorage } from '../../infrastructure/auth/MfaService';
import { credentialSecret } from '../integrations/credentialCrypto';
import { refreshAnthropicToken, OAUTH_SAFETY_MARGIN_MS, type AnthropicOAuthTokens } from './anthropicOAuth';
import { isRevokedRefresh } from './subscriptionOAuthCode';
import type { ProviderAuthType } from './llmProviderCatalog';
import { loadProviderRow } from './loadProviderRow';
import { setTenantProviderOAuth } from './tenantProviderKeyStore';
import type { AnthropicAuth, AnthropicResolution } from './tenantCredentialTypes';

type Env = HonoEnv['Bindings'];

/**
 * Resolve a tenant's Anthropic credential to a ready-to-use auth, refreshing and
 * re-persisting the OAuth subscription token when it has expired — AND reporting a
 * {@link ByoUnresolvedReason} when a stored credential can't be used. Hardening: a
 * transient refresh failure (5xx/429/network) does NOT force the tenant off their own
 * account while the access token is still within its REAL validity (the stored `expires`
 * already subtracted {@link OAUTH_SAFETY_MARGIN_MS}); we reuse the existing access token
 * and only give up (reason `revoked`/`expired`) once it's genuinely past expiry.
 */
export async function resolveAnthropicResolution(
  env: Env,
  tenantId: number,
  fresh = false,
): Promise<AnthropicResolution> {
  const row = await loadProviderRow(env, tenantId, 'anthropic', fresh);
  if (row?.lookup_failed) return { auth: null, reason: 'lookup_failed' };
  if (!row?.key_enc) return { auth: null }; // nothing connected — not a failure
  const authType = (row.auth_type ?? 'api_key') as ProviderAuthType;

  let decrypted: string;
  try {
    decrypted = await decryptSecretFromStorage(row.key_enc, credentialSecret(env), { tenantId, legacySecret: env.JWT_SECRET });
  } catch {
    return { auth: null, reason: 'undecryptable' };
  }

  if (authType === 'api_key') {
    return { auth: { mode: 'api_key', key: decrypted } };
  }

  // OAuth subscription: decode, refresh if expired, persist the rotated tokens.
  let tokens: AnthropicOAuthTokens;
  try {
    tokens = JSON.parse(decrypted) as AnthropicOAuthTokens;
  } catch {
    return { auth: null, reason: 'undecryptable' };
  }
  if (!tokens.access || !tokens.refresh) return { auth: null, reason: 'undecryptable' };

  if (Date.now() < tokens.expires) {
    return { auth: { mode: 'oauth', accessToken: tokens.access } };
  }
  if (!fresh) return resolveAnthropicResolution(env, tenantId, true); // see the OpenAI resolver

  try {
    const refreshed = await refreshAnthropicToken(tokens.refresh);
    await setTenantProviderOAuth(env, tenantId, 'anthropic', refreshed, null);
    return { auth: { mode: 'oauth', accessToken: refreshed.access } };
  } catch (e) {
    // A dead refresh token (400 invalid_grant / 401 / 403) is terminal — reconnect required.
    if (isRevokedRefresh(e)) return { auth: null, reason: 'revoked' };
    // Transient refresh failure (5xx/429/network): if the access token is still within
    // its REAL validity window, keep using it rather than degrading to the shared pool.
    if (Date.now() < tokens.expires + OAUTH_SAFETY_MARGIN_MS) {
      return { auth: { mode: 'oauth', accessToken: tokens.access } };
    }
    return { auth: null, reason: 'expired' };
  }
}

/**
 * Resolve a tenant's Anthropic credential to a ready-to-use auth (or null). Thin
 * projection of {@link resolveAnthropicResolution} kept for call sites that only need
 * the auth (e.g. the /v1/messages direct-Claude branch).
 */
export async function resolveAnthropicAuth(
  env: Env,
  tenantId: number,
): Promise<AnthropicAuth | null> {
  return (await resolveAnthropicResolution(env, tenantId)).auth;
}

/**
 * Resolve a tenant's Claude SUBSCRIPTION access token for the gateway cascade,
 * refreshing if expired. Returns null when the tenant has no Anthropic credential
 * OR it's an API key (the cascade keeps its operator-key floor for that case).
 * Thin wrapper over {@link resolveAnthropicAuth} so the proxy call sites share one
 * "give me a subscription token or nothing" entry point.
 */
export async function resolveAnthropicOAuthToken(env: Env, tenantId: number): Promise<string | null> {
  const auth = await resolveAnthropicAuth(env, tenantId);
  return auth?.mode === 'oauth' ? auth.accessToken : null;
}
