/**
 * A tenant's stored OAuth subscription: read it, and rotate it when it no longer serves.
 *
 * A refresh token is single use, so at most ONE caller may present the stored one. Rotation holds
 * a row lock on the credential from the read to the write: a second caller waits, then reads the
 * tokens the first one stored and uses those. The lock belongs to a database transaction, so it
 * ends with the holder: a crashed isolate drops its connection, and one that hangs is cut off by
 * the idle limit below.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { HonoEnv } from '../../env';
import { decryptSecretFromStorage } from '../../infrastructure/auth/MfaService';
import { buildDatabase, inTransaction, type Db } from '../../infrastructure/database/connection';
import { tenantLlmProviderKeys } from '../../infrastructure/database/schema';
import { credentialSecret } from '../integrations/credentialCrypto';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { OAUTH_SAFETY_MARGIN_MS } from './anthropicOAuth';
import type { LlmProvider } from './llmProviderCatalog';
import { loadProviderRow } from './loadProviderRow';
import { isRevokedRefresh } from './subscriptionOAuthCode';
import type { ByoUnresolvedReason, SubscriptionOAuthTokens } from './tenantCredentialTypes';
import { invalidateProviderCredential, writeProviderCredential } from './tenantProviderKeyStore';

type Env = HonoEnv['Bindings'];

/** How long a caller waits for another's refresh, and how long a silent holder keeps the lock. */
const LOCK_WAIT = '8s';
const HOLDER_IDLE_LIMIT = '30s';

/** What differs between the providers. */
export interface SubscriptionRules<T extends SubscriptionOAuthTokens> {
  /** May this access token still be handed out? */
  usable: (tokens: T) => boolean;
  /** Exchange a refresh token for new tokens. */
  refresh: (refreshToken: string) => Promise<T>;
  /** Does the stored blob carry everything this provider needs, beyond the token pair? */
  complete?: (tokens: T) => boolean;
}

/** The tokens to use, or none with the reason (no reason = no subscription is connected). */
export type StoredSubscription<T> =
  | { tokens: T; reason?: undefined }
  | { tokens: null; reason?: ByoUnresolvedReason };

/** Decrypt and parse a stored token blob; null when it cannot be used. */
async function decodeTokens<T extends SubscriptionOAuthTokens>(
  env: Env, tenantId: number, provider: LlmProvider, keyEnc: string, rules: SubscriptionRules<T>,
): Promise<T | null> {
  try {
    const plain = await decryptSecretFromStorage(keyEnc, credentialSecret(env), { tenantId, legacySecret: env.JWT_SECRET });
    const tokens = JSON.parse(plain) as T;
    return tokens.access && tokens.refresh && (rules.complete?.(tokens) ?? true) ? tokens : null;
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/llm/storedSubscription.ts', operation: 'decodeTokens', level: 'warning', context: { tenantId, provider },
    }, { env });
    return null;
  }
}

/** The stored tokens under the row lock, refreshed when still unusable once the lock is held. */
async function rotateUnderLock<T extends SubscriptionOAuthTokens>(
  env: Env, tenantId: number, provider: LlmProvider, rules: SubscriptionRules<T>,
): Promise<StoredSubscription<T>> {
  const outcome = await inTransaction(buildDatabase(env), async (tx): Promise<StoredSubscription<T> & { rotated?: true }> => {
    await tx.execute(sql`SELECT set_config('lock_timeout', ${LOCK_WAIT}, true), set_config('idle_in_transaction_session_timeout', ${HOLDER_IDLE_LIMIT}, true)`);
    const [row] = await tx
      .select({ keyEnc: tenantLlmProviderKeys.keyEnc, authType: tenantLlmProviderKeys.authType })
      .from(tenantLlmProviderKeys)
      .where(and(eq(tenantLlmProviderKeys.tenantId, tenantId), eq(tenantLlmProviderKeys.provider, provider)))
      .for('update');
    // Removed, or replaced by an API key, while this caller waited.
    if (!row?.keyEnc || row.authType !== 'oauth') return { tokens: null };
    const stored = await decodeTokens(env, tenantId, provider, row.keyEnc, rules);
    if (!stored) return { tokens: null, reason: 'undecryptable' };
    if (rules.usable(stored)) return { tokens: stored };
    const tokens = await rules.refresh(stored.refresh);
    await writeProviderCredential(tx as unknown as Db, env, tenantId, provider, JSON.stringify(tokens), 'oauth', null);
    return { tokens, rotated: true };
  });
  if (outcome.rotated) {
    // The new tokens are committed. A cached copy that outlives a failed drop is re-read from
    // the database before anything is rotated, so it must not cost this caller its answer.
    await invalidateProviderCredential(env, tenantId, provider).catch((error: unknown) => {
      reportCaughtError(error, {
        source: 'application/llm/storedSubscription.ts', operation: 'invalidateAfterRotation', context: { tenantId, provider },
      }, { env });
    });
  }
  return outcome.tokens ? { tokens: outcome.tokens } : outcome;
}

/**
 * The tenant's subscription tokens for `provider`, rotated when they no longer serve. A transient
 * refresh failure does not disconnect a working account: the held token is still returned inside
 * its safety margin, and only a refused refresh token reads as `revoked`.
 */
export async function resolveStoredSubscription<T extends SubscriptionOAuthTokens>(
  env: Env,
  tenantId: number,
  provider: LlmProvider,
  rules: SubscriptionRules<T>,
  fresh = false,
): Promise<StoredSubscription<T>> {
  const row = await loadProviderRow(env, tenantId, provider, fresh);
  if (row?.lookup_failed) return { tokens: null, reason: 'lookup_failed' };
  if (!row?.key_enc || (row.auth_type ?? 'api_key') !== 'oauth') return { tokens: null };
  const held = await decodeTokens(env, tenantId, provider, row.key_enc, rules);
  if (!held) return { tokens: null, reason: 'undecryptable' };
  if (rules.usable(held)) return { tokens: held };
  // Unusable per the CACHED row: read the database before opening a transaction, so a refresh
  // another isolate already made is picked up by a plain read.
  if (!fresh) return resolveStoredSubscription(env, tenantId, provider, rules, true);
  try {
    return await rotateUnderLock(env, tenantId, provider, rules);
  } catch (error) {
    if (isRevokedRefresh(error)) return { tokens: null, reason: 'revoked' };
    reportCaughtError(error, {
      source: 'application/llm/storedSubscription.ts', operation: 'rotate', level: 'warning', context: { tenantId, provider },
    }, { env });
    return Date.now() < held.expires + OAUTH_SAFETY_MARGIN_MS ? { tokens: held } : { tokens: null, reason: 'expired' };
  }
}
