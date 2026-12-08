/**
 * Resolve-and-rotate use cases for the non-Anthropic OAuth subscriptions a tenant can
 * connect (ChatGPT/Codex, SuperGrok, Kimi Code) — carved out of `tenantProviderKeyService`.
 */
import type { HonoEnv } from '../../env';
import { decryptSecretFromStorage } from '../../infrastructure/auth/MfaService';
import { credentialSecret } from '../integrations/credentialCrypto';
import { OAUTH_SAFETY_MARGIN_MS } from './anthropicOAuth';
import { isRevokedRefresh } from './subscriptionOAuthCode';
import { refreshOpenAICodexToken, type OpenAICodexOAuthTokens } from './openaiCodexOAuth';
import { refreshXaiToken, type XaiOAuthTokens } from './xaiOAuth';
import { refreshKimiOAuth, type KimiOAuthTokens } from './kimiOAuth';
import { loadProviderRow } from './loadProviderRow';
import { setTenantProviderOAuth } from './tenantProviderKeyStore';
import type { KimiOAuthResolution, OpenAICodexResolution, XaiOAuthResolution } from './tenantCredentialTypes';

type Env = HonoEnv['Bindings'];

/** Resolve and rotate a tenant's ChatGPT/Codex subscription credential. */
export async function resolveOpenAICodexResolution(env: Env, tenantId: number, fresh = false): Promise<OpenAICodexResolution> {
  const row = await loadProviderRow(env, tenantId, 'openai', fresh);
  if (row?.lookup_failed) return { auth: null, reason: 'lookup_failed' };
  if (!row?.key_enc || (row.auth_type ?? 'api_key') !== 'oauth') return { auth: null };
  let tokens: OpenAICodexOAuthTokens;
  try {
    tokens = JSON.parse(await decryptSecretFromStorage(row.key_enc, credentialSecret(env), { tenantId, legacySecret: env.JWT_SECRET })) as OpenAICodexOAuthTokens;
  } catch { return { auth: null, reason: 'undecryptable' }; }
  if (!tokens.access || !tokens.refresh || !tokens.accountId) return { auth: null, reason: 'undecryptable' };
  if (Date.now() < tokens.expires) return { auth: { accessToken: tokens.access, accountId: tokens.accountId } };
  // Expired per the CACHED row: re-read before rotating so a refresh another isolate already
  // made is used instead of replaying the retired refresh token.
  if (!fresh) return resolveOpenAICodexResolution(env, tenantId, true);
  try {
    const refreshed = await refreshOpenAICodexToken(tokens.refresh);
    await setTenantProviderOAuth(env, tenantId, 'openai', refreshed, null);
    return { auth: { accessToken: refreshed.access, accountId: refreshed.accountId } };
  } catch (e) {
    if (isRevokedRefresh(e)) return { auth: null, reason: 'revoked' };
    if (Date.now() < tokens.expires + OAUTH_SAFETY_MARGIN_MS) return { auth: { accessToken: tokens.access, accountId: tokens.accountId } };
    return { auth: null, reason: 'expired' };
  }
}

export async function resolveXaiOAuthResolution(env: Env, tenantId: number, fresh = false): Promise<XaiOAuthResolution> {
  const row = await loadProviderRow(env, tenantId, 'xai', fresh);
  if (row?.lookup_failed) return { token: null, reason: 'lookup_failed' };
  if (!row?.key_enc || (row.auth_type ?? 'api_key') !== 'oauth') return { token: null };
  let tokens: XaiOAuthTokens;
  try { tokens = JSON.parse(await decryptSecretFromStorage(row.key_enc, credentialSecret(env), { tenantId, legacySecret: env.JWT_SECRET })) as XaiOAuthTokens; }
  catch { return { token: null, reason: 'undecryptable' }; }
  if (!tokens.access || !tokens.refresh) return { token: null, reason: 'undecryptable' };
  if (Date.now() < tokens.expires) return { token: tokens.access };
  if (!fresh) return resolveXaiOAuthResolution(env, tenantId, true); // see the OpenAI resolver
  try {
    const refreshed = await refreshXaiToken(tokens.refresh);
    await setTenantProviderOAuth(env, tenantId, 'xai', refreshed, null);
    return { token: refreshed.access };
  } catch (e) {
    if (isRevokedRefresh(e)) return { token: null, reason: 'revoked' };
    if (Date.now() < tokens.expires + OAUTH_SAFETY_MARGIN_MS) return { token: tokens.access };
    return { token: null, reason: 'expired' };
  }
}

/**
 * Resolve and rotate a tenant's Kimi Code subscription credential.
 *
 * Deliberately the same shape as {@link resolveXaiOAuthResolution}, with one difference
 * that matters downstream: the resolved token is delivered as the `kimi` VENDOR KEY
 * rather than threaded as its own field. Kimi's access token is an ordinary Bearer for
 * the same `kimi-code` endpoint an API key would have used, so dispatch, the local-egress
 * relay and the credential probe all keep working with no new wiring — an OAuth Kimi and
 * an api-key Kimi are indistinguishable by the time they reach a vendor.
 *
 * Refresh is not an edge case here. Kimi's access tokens live FIFTEEN minutes, so this
 * rotates on nearly every resolution, and the rotated refresh token must be stored or the
 * next call presents one the server has already retired.
 */
/**
 * `rejected`: the access token a client's provider call was just refused with (401) although
 * it had not expired — a second sign-in on the same account revoked it. When it is the token
 * held, the grant is rotated now; any other value means a rotation already happened, so the
 * current token is the answer.
 */
export async function resolveKimiOAuthResolution(env: Env, tenantId: number, fresh = false, rejected?: string): Promise<KimiOAuthResolution> {
  const row = await loadProviderRow(env, tenantId, 'kimi', fresh);
  if (row?.lookup_failed) return { token: null, reason: 'lookup_failed' };
  if (!row?.key_enc || (row.auth_type ?? 'api_key') !== 'oauth') return { token: null };
  let tokens: KimiOAuthTokens;
  try { tokens = JSON.parse(await decryptSecretFromStorage(row.key_enc, credentialSecret(env), { tenantId, legacySecret: env.JWT_SECRET })) as KimiOAuthTokens; }
  catch { return { token: null, reason: 'undecryptable' }; }
  if (!tokens.access || !tokens.refresh) return { token: null, reason: 'undecryptable' };
  // Refresh AHEAD of expiry: this token is also handed to a client's machine (`localCredential`),
  // which runs a whole turn on it. Kimi's stored expiry is the real one, so handing it out
  // until the last second sent clients a token that died mid-turn ("API Key … expired").
  const refused = rejected !== undefined && rejected === tokens.access;
  if (!refused && Date.now() < tokens.expires - OAUTH_SAFETY_MARGIN_MS) return { token: tokens.access, expires: tokens.expires };
  if (!fresh) return resolveKimiOAuthResolution(env, tenantId, true, rejected); // see the OpenAI resolver
  try {
    const refreshed = await refreshKimiOAuth(tokens.refresh);
    await setTenantProviderOAuth(env, tenantId, 'kimi', refreshed, null);
    return { token: refreshed.access, expires: refreshed.expires };
  } catch (e) {
    if (isRevokedRefresh(e)) return { token: null, reason: 'revoked' };
    // A refresh that failed for a transient reason must not disconnect a working account:
    // inside the safety margin the existing token is still worth trying. A refused one too:
    // answering null here would read as "reconnect" and prompt for a sign-in over a blip.
    if (Date.now() < tokens.expires + OAUTH_SAFETY_MARGIN_MS) return { token: tokens.access, expires: tokens.expires };
    return { token: null, reason: 'expired' };
  }
}
