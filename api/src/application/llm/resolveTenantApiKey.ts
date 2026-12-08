/**
 * Resolving a raw `bfk_*` key to its tenant, and stamping its last-used time — carved out
 * of `tenantApiKeyService`.
 */
import { eq, isNull, lt, or } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { tenantApiKeys } from '../../infrastructure/database/schema';
import { hashSecret } from '../../infrastructure/auth/HashService';
import { tenantApiKeyHashIs } from './tenantApiKeyLookup';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { keyHasScope, scopesOfKeyRow, type TenantApiScope } from './tenantApiKeyAccessPolicy';
import { deserializeOrigins } from './tenantApiKeyRecord';

export interface ResolvedTenantApiKey {
  keyId:    string;
  tenantId: number;
  /** Null / empty = unrestricted (a legacy full-tenant key). */
  scopes:   string[] | null;
  /** Null = server-only. Callers that accept browser traffic must run `originAllowed`. */
  allowedOrigins: string[] | null;
}

/**
 * Resolve a raw `bfk_*` key, enforcing `required` if given.
 *
 * The ONE place a non-gateway route decides whether a key-bearing caller is
 * allowed in. Before migration 0472 the public developer API had its own copy of
 * "hash it, look it up, is it revoked" against its own table, and it asked about
 * neither scopes nor origins — which is how a second credential model always
 * starts, and why there is now only one.
 *
 * Returns `null` for every failure — unknown, revoked, or insufficiently scoped —
 * so the caller cannot accidentally tell an attacker which of the three it was.
 *
 * Deliberately NOT read through `resolveKeyCached`: that cache stores the
 * GATEWAY's auth envelope (plan, limits, membership) under the same key, and
 * teaching it to hold two different shapes for one hash is how a cache starts
 * answering the wrong question. This is one indexed lookup on a unique column.
 */
export async function resolveTenantApiKey(
  db: Db,
  rawKey: string,
  required?: TenantApiScope,
  /** `hashSecret(rawKey.trim())` when the caller already computed it (the cached door
   *  hashes for its cache key) — so one request hashes ONCE, not twice. */
  knownKeyHash?: string,
): Promise<ResolvedTenantApiKey | null> {
  const raw = rawKey?.trim();
  if (!raw) return null;
  const keyHash = knownKeyHash ?? await hashSecret(raw);

  const [row] = await db
    .select({
      id:             tenantApiKeys.id,
      tenantId:       tenantApiKeys.tenantId,
      scopesJson:     tenantApiKeys.scopesJson,
      allowedOrigins: tenantApiKeys.allowedOrigins,
    })
    .from(tenantApiKeys)
    // Not tenant-filtered, and cannot be: resolving the credential is HOW the
    // tenant is learned. Possession of the secret is the access predicate, which
    // is exactly what `share_token` names.
    .where(acrossTenants(
      tenantApiKeys,
      'share_token',
      tenantApiKeyHashIs(keyHash),
      isNull(tenantApiKeys.revokedAt),
    ))
    .limit(1);
  if (!row) return null;

  const scopes = scopesOfKeyRow(row);
  if (required && !keyHasScope(scopes, required)) return null;

  return {
    keyId: row.id,
    tenantId: row.tenantId,
    scopes,
    allowedOrigins: deserializeOrigins(row.allowedOrigins),
  };
}

/**
 * How stale a key's `last_used_at` may get before it is written again.
 *
 * The column only feeds the key list's "last used" cell; nothing compares it to a
 * threshold. Writing it on every public-API request was 29k UPDATEs on 37 rows —
 * the same shape as `auth_tokens.last_seen_at` before its throttle, and the same
 * answer: fifteen minutes (see `LAST_SEEN_THROTTLE_MS` in
 * `application/auth/sessionRevocation.ts`) is invisible in a recency column.
 */
export const KEY_LAST_USED_THROTTLE_MS = 15 * 60_000;

/** The read-through cache key marking "this key was stamped within the window". */
export const keyTouchCacheKey = (keyId: string): string => `tenant-api-key:touched:${keyId}`;

/**
 * Stamp a key as used — at most once per {@link KEY_LAST_USED_THROTTLE_MS}.
 * Fire-and-forget from the caller's `waitUntil`.
 *
 * Two layers, so the common case costs nothing:
 *   - the isolate's read-through L1 remembers a stamp for the window, so a key
 *     polled from one isolate does not even send the statement;
 *   - the UPDATE itself is conditional on the stored value being older than the
 *     window, so a stamp from a cold isolate is a no-op row match, not a write.
 *
 * `keyId` only ever comes from a `resolveTenantApiKey` that just succeeded, so
 * the same possession-of-the-secret predicate governs it.
 */
export async function touchTenantApiKey(db: Db, keyId: string): Promise<void> {
  await getOrSetCached(
    undefined,
    keyTouchCacheKey(keyId),
    async () => {
      const cutoff = new Date(Date.now() - KEY_LAST_USED_THROTTLE_MS);
      await db
        .update(tenantApiKeys)
        .set({ lastUsedAt: new Date() })
        .where(acrossTenants(
          tenantApiKeys,
          'share_token',
          eq(tenantApiKeys.id, keyId),
          or(isNull(tenantApiKeys.lastUsedAt), lt(tenantApiKeys.lastUsedAt, cutoff)),
        ));
      return true;
    },
    { l1TtlMs: KEY_LAST_USED_THROTTLE_MS },
  );
}
