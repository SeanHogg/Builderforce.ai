/**
 * Is the session behind a gateway call still open? A signed token stays valid until it expires, so
 * the gateway asks what `authMiddleware` asks: that neither the token nor its login session was
 * ended and, for a session exchanged from an editor key, that the key was not revoked.
 *
 * Cost: both answers are cached (5 minutes in KV, 30 seconds in the isolate) and dropped by the
 * writes that end them, so a warm call makes no query; a cold one makes one per answer, in parallel.
 */
import type { Env } from '../../env';
import { UnauthorizedError } from '../../domain/shared/errors';
import { OUTAGE_STALE_TTL_SECONDS, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import type { Db } from '../../infrastructure/database/connection';
import { assertActiveToken, findActiveTokenCached } from '../auth/sessionRevocation';
import { TenantAccessError } from './gatewayAccessTypes';
import { keyIsExpired, loadTenantApiKey } from './gatewayTenantApiKeyLoader';
import { editorKeyCacheKey } from './tenantApiKeyLifecycle';

/** The creator of a live key, by key id; null when it is revoked, expired or unknown. */
async function liveKeyCreator(env: Env, db: Db, keyId: string): Promise<string | null> {
  const live = await getOrSetCached(env, editorKeyCacheKey(keyId), async () => {
    const key = await loadTenantApiKey(db, { id: keyId });
    if (!key.ok) return null;
    const { createdByUserId, expiresAt } = key.payload as { createdByUserId: string | null; expiresAt: string | null };
    return { createdByUserId, expiresAt };
  }, { kvTtlSeconds: 5 * 60, l1TtlMs: 30_000, staleOnUnavailableSeconds: OUTAGE_STALE_TTL_SECONDS });
  return live && !keyIsExpired(live.expiresAt) ? live.createdByUserId : null;
}

/** Refuse (401) a person's session that was ended. A token with no `jti` is made and used in process. */
export async function assertLiveSession(
  env: Env, db: Db, session: { sub: string; jti?: string; kid?: string },
): Promise<void> {
  const [token, creator] = await Promise.all([
    session.jti ? findActiveTokenCached(env, db, session.sub, session.jti) : undefined,
    session.kid ? liveKeyCreator(env, db, session.kid) : undefined,
  ]);
  try {
    if (token !== undefined) assertActiveToken(token);
  } catch (error) {
    if (error instanceof UnauthorizedError) throw new TenantAccessError(401, 'session_revoked', error.message);
    throw error;
  }
  if (creator !== undefined && creator !== session.sub) {
    throw new TenantAccessError(401, 'invalid_api_key', 'Invalid or revoked API key');
  }
}
