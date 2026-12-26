/**
 * Resolve-and-rotate use cases for the non-Anthropic OAuth subscriptions a tenant can
 * connect (ChatGPT/Codex, SuperGrok, Kimi Code) — carved out of `tenantProviderKeyService`.
 * The reading, the locked rotation and the failure reasons are `storedSubscription.ts`; each
 * provider here is its rules plus the shape its callers read.
 */
import type { HonoEnv } from '../../env';
import { OAUTH_SAFETY_MARGIN_MS } from './anthropicOAuth';
import { refreshOpenAICodexToken, type OpenAICodexOAuthTokens } from './openaiCodexOAuth';
import { refreshXaiToken, type XaiOAuthTokens } from './xaiOAuth';
import { refreshKimiOAuth, type KimiOAuthTokens } from './kimiOAuth';
import { resolveStoredSubscription } from './storedSubscription';
import type { KimiOAuthResolution, OpenAICodexResolution, XaiOAuthResolution } from './tenantCredentialTypes';

type Env = HonoEnv['Bindings'];

/** Resolve and rotate a tenant's ChatGPT/Codex subscription credential. */
export async function resolveOpenAICodexResolution(env: Env, tenantId: number, fresh = false): Promise<OpenAICodexResolution> {
  const { tokens, reason } = await resolveStoredSubscription<OpenAICodexOAuthTokens>(env, tenantId, 'openai', {
    usable: (held) => Date.now() < held.expires,
    refresh: refreshOpenAICodexToken,
    complete: (held) => Boolean(held.accountId),
  }, fresh);
  return tokens
    ? { auth: { accessToken: tokens.access, accountId: tokens.accountId } }
    : { auth: null, ...(reason ? { reason } : {}) };
}

export async function resolveXaiOAuthResolution(env: Env, tenantId: number, fresh = false): Promise<XaiOAuthResolution> {
  const { tokens, reason } = await resolveStoredSubscription<XaiOAuthTokens>(env, tenantId, 'xai', {
    usable: (held) => Date.now() < held.expires,
    refresh: refreshXaiToken,
  }, fresh);
  return tokens ? { token: tokens.access } : { token: null, ...(reason ? { reason } : {}) };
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
 *
 * `rejected`: the access token a client's provider call was just refused with (401) although
 * it had not expired — a second sign-in on the same account revoked it. When it is the token
 * held, the grant is rotated now; any other value means a rotation already happened, so the
 * current token is the answer.
 */
export async function resolveKimiOAuthResolution(env: Env, tenantId: number, fresh = false, rejected?: string): Promise<KimiOAuthResolution> {
  const { tokens, reason } = await resolveStoredSubscription<KimiOAuthTokens>(env, tenantId, 'kimi', {
    // Refresh AHEAD of expiry: this token is also handed to a client's machine (`localCredential`),
    // which runs a whole turn on it. Kimi's stored expiry is the real one, so handing it out
    // until the last second sent clients a token that died mid-turn ("API Key … expired").
    usable: (held) => held.access !== rejected && Date.now() < held.expires - OAUTH_SAFETY_MARGIN_MS,
    refresh: refreshKimiOAuth,
  }, fresh);
  return tokens
    ? { token: tokens.access, expires: tokens.expires }
    : { token: null, ...(reason ? { reason } : {}) };
}
