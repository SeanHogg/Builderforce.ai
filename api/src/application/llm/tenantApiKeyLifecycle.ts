/**
 * List, update and revoke tenant API keys — carved out of `tenantApiKeyService`. Shared by
 * the owner self-service flow and the superadmin mint-on-behalf flow.
 */
import { and, desc, eq, isNull } from 'drizzle-orm';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { tenantApiKeys } from '../../infrastructure/database/schema';
import { hashSecret } from '../../infrastructure/auth/HashService';
import { invalidateKeyCache } from '../../infrastructure/auth/keyResolutionCache';
import { invalidateCachedStrictAfterRevoke } from '../../infrastructure/cache/invalidateAfterDelete';
import { tenantApiKeyHashIs } from './tenantApiKeyLookup';
import {
  KEY_ROW_COLUMNS,
  SITE_KEY_PREFIX,
  serializeOrigins,
  toKeyRow,
  type ApiKeyPolicyInput,
  type TenantApiKeyRow,
} from './tenantApiKeyRecord';

/** List every key for a tenant, newest first. Raw key is never returned. */
export async function listTenantApiKeys(db: Db, tenantId: number): Promise<TenantApiKeyRow[]> {
  const rows = await db
    .select(KEY_ROW_COLUMNS)
    .from(tenantApiKeys)
    .where(eq(tenantApiKeys.tenantId, tenantId))
    .orderBy(desc(tenantApiKeys.createdAt));

  return rows.map((r) => toKeyRow(r));
}

export interface UpdateTenantApiKeyInput extends ApiKeyPolicyInput {
  tenantId: number;
  keyId:    string;
  /** When provided, replaces the existing name. Empty string is rejected. */
  name?:    string;
  /**
   * When provided (including explicit `null`), replaces the existing origin
   * allowlist. `undefined` leaves the existing value untouched.
   */
  allowedOrigins?: string[] | null;
  /** Required to invalidate the auth cache so the new policy takes effect immediately. */
  env?: Env;
}

/**
 * Partial update for a tenant API key — name and/or allowed origins. Returns
 * the updated row, or `null` when no key matches the (tenantId, keyId) pair
 * or when the key is revoked. Always invalidates the auth cache when an
 * `env` is provided so the new policy takes effect within ~1 request rather
 * than waiting for the existing 60s TTL.
 *
 * Used by both the owner self-service flow and the superadmin mint-on-behalf
 * flow (DRY — single source for the partial-update semantics + cache-bust).
 */
export async function updateTenantApiKey(
  db: Db,
  args: UpdateTenantApiKeyInput,
): Promise<TenantApiKeyRow | null> {
  // Build the patch only from fields the caller actually supplied — avoids
  // accidentally clearing one column when the caller only wanted to set another.
  const patch: Record<string, unknown> = {};
  if (typeof args.name === 'string') {
    const trimmed = args.name.trim();
    if (trimmed.length === 0) return null; // empty rename is rejected; surface as no-op
    patch.name = trimmed;
  }
  if (args.allowedOrigins !== undefined) {
    patch.allowedOrigins = serializeOrigins(args.allowedOrigins);
  }
  // The policy fields: `null` clears one, `undefined` leaves it. The caller has already validated them.
  if (args.defaultBaseline !== undefined) patch.defaultBaseline = args.defaultBaseline;
  if (args.monthlyBudgetCents !== undefined) patch.monthlyBudgetCents = args.monthlyBudgetCents;
  if (args.rpm !== undefined) patch.rpm = args.rpm;
  if (Object.keys(patch).length === 0) return null;

  const [row] = await db
    .update(tenantApiKeys)
    .set(patch)
    .where(and(
      eq(tenantApiKeys.id, args.keyId),
      eq(tenantApiKeys.tenantId, args.tenantId),
      isNull(tenantApiKeys.revokedAt),
    ))
    .returning({ ...KEY_ROW_COLUMNS, keyHash: tenantApiKeys.keyHash });
  if (!row) return null;

  // The policy rides the cached auth envelope, so a changed budget/rpm/baseline must drop it.
  if (args.env) {
    await invalidateKeyCache(args.env, 'bfk', row.keyHash);
  }

  return toKeyRow(row);
}

/** Where the gateway keeps its answer about the key behind an editor session (`gatewaySession`). */
export const editorKeyCacheKey = (keyId: string): string => `auth:editor-key:v2:${keyId}`;

/** Drop what is cached about the key a revoke just flagged, and about sessions made from it; false when it flagged none. */
async function dropRevokedKey(row: { id: string; keyHash: string } | undefined, env?: Env): Promise<boolean> {
  if (row && env) await Promise.all([invalidateKeyCache(env, 'bfk', row.keyHash), invalidateCachedStrictAfterRevoke(env, editorKeyCacheKey(row.id))]);
  return row !== undefined;
}

/**
 * Revoke a key. Returns true if the key existed, was for the given tenant,
 * and was active. Also invalidates the auth cache so the revocation takes
 * effect immediately rather than waiting up to 60s for the cached "valid"
 * entry to expire.
 *
 * Cache invalidation needs the key *hash* (cache key), which we fetch in the
 * same query that flags the row revoked — single DB round-trip.
 */
export async function revokeTenantApiKey(
  db: Db,
  args: { tenantId: number; keyId: string; env?: Env },
): Promise<boolean> {
  const [row] = await db
    .update(tenantApiKeys)
    .set({ revokedAt: new Date() })
    .where(scopedToTenant(tenantApiKeys, args.tenantId, eq(tenantApiKeys.id, args.keyId), isNull(tenantApiKeys.revokedAt)))
    .returning({ id: tenantApiKeys.id, keyHash: tenantApiKeys.keyHash });
  return dropRevokedKey(row, args.env);
}

/**
 * Self-service revoke of a `bfk_*` key by presenting the raw key itself —
 * possession of the key authorizes its own revocation, so this needs no JWT or
 * tenant/key-id context. Used by editor clients (VS Code) on sign-out so the
 * server-side key dies with the local session instead of being orphaned.
 *
 * Returns true if an active key matched and was revoked. Idempotent: a
 * malformed key, an unknown key, or an already-revoked key all return false
 * without error (nothing to leak — the caller never learns whether the key
 * existed). Invalidates the auth cache so the revocation is immediate.
 */
export async function revokeTenantApiKeyByRawKey(
  db: Db,
  args: { rawKey: string; env?: Env },
): Promise<boolean> {
  const raw = args.rawKey?.trim();
  if (!raw) return false;
  // Possession authorizes revocation only for a SECRET key. A `bfr_` site key is
  // public (it is in the page source of the customer's site), so holding it proves
  // nothing — anyone could switch a customer's recording off. Site keys are revoked
  // by a member, through the site.
  if (raw.startsWith(SITE_KEY_PREFIX)) return false;
  const keyHash = await hashSecret(raw);

  const [row] = await db
    .update(tenantApiKeys)
    .set({ revokedAt: new Date() })
    // The presented key IS the credential that governs the write: whoever holds it may revoke it, whatever its tenant.
    .where(acrossTenants(tenantApiKeys, 'session_credential', tenantApiKeyHashIs(keyHash), isNull(tenantApiKeys.revokedAt)))
    .returning({ id: tenantApiKeys.id, keyHash: tenantApiKeys.keyHash });
  return dropRevokedKey(row, args.env);
}
