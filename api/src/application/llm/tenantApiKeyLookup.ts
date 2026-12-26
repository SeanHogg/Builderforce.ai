/**
 * The ONE spelling of "the `tenant_api_keys` row whose secret hashes to X". Every door that
 * resolves a presented `bfk_*` secret (gateway auth, the scoped service-token resolver, the
 * revoke-by-secret path, the key → session exchange) filters on {@link tenantApiKeyHashIs}
 * instead of writing the predicate again.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { tenantApiKeys } from '../../infrastructure/database/schema';

/** The predicate: this row's `key_hash` is `keyHash`. */
export function tenantApiKeyHashIs(keyHash: string) {
  return eq(tenantApiKeys.keyHash, keyHash);
}

/**
 * The columns the key → editor-session exchange reads, found by secret hash (not tenant-scoped:
 * possession of the secret is how the tenant is learned). Undefined for an unknown hash.
 */
export async function findKeyRowForExchange(db: Db, keyHash: string) {
  const [found] = await db
    .select({
      id: tenantApiKeys.id,
      tenantId: tenantApiKeys.tenantId,
      expiresAt: tenantApiKeys.expiresAt,
      revokedAt: tenantApiKeys.revokedAt,
      createdByUserId: tenantApiKeys.createdByUserId,
      client: tenantApiKeys.client,
      scopesJson: tenantApiKeys.scopesJson,
      allowedOrigins: tenantApiKeys.allowedOrigins,
    })
    .from(tenantApiKeys)
    .where(tenantApiKeyHashIs(keyHash))
    .limit(1);
  return found;
}
