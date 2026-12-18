/**
 * API-key → tenant resolution cache, expressed on the ONE read-through helper.
 *
 * Hit path: L1 (in-isolate) then KV. Miss path: ~30-80ms (Neon round-trip from a
 * Worker). After the first call for any given key, every subsequent call for the
 * next year is a cache hit.
 *
 * Cache key format:  `auth:<keyType>:[v<n>:]<sha256(rawKey)>` for `bfk`/`clk`;
 *                    `auth:jwt:<sha256(tenantId:userId)>` for the JWT path. The
 *                    optional `v<n>` segment is the cached-VALUE schema version — see
 *                    {@link KEY_CACHE_SCHEMA}.
 * Cached value:      the ResolvedKey envelope — a rejection is cached too (for
 *                    {@link NEGATIVE_TTL_SECONDS} only), so a stranger hammering a
 *                    dead key costs one DB read a minute, not one per request.
 *
 * Two TTL regimes: `bfk`/`clk` keys use the 365-day TTL and rely on explicit
 * `invalidateKeyCache` calls from every auth-affecting mutation. The `jwt`
 * membership path uses a short TTL (`JWT_TTL_SECONDS`) and self-heals — there
 * is no single tenant_members mutation hook, so membership/role/superadmin
 * changes propagate within that window. `invalidateJwtMembershipCache` is an
 * optional fast-path for callers that want instant propagation.
 *
 * **TTL is intentionally long (365 days) because every mutation that
 * affects auth resolution explicitly calls `invalidateKeyCache`** —
 * specifically: revoke, update (origin allowlist / name), agentHost deactivation,
 * agentHost daily-limit change. Mint creates no cache entry to invalidate (the
 * first call populates it). Tenant plan/billing changes invalidate their OWN
 * cache (`application/tenant/tenantPlanCache`) — `resolveTenantPlan` reads that
 * snapshot, outside this block.
 *
 * If you add a new mutation that changes auth resolution, you MUST call
 * `invalidateKeyCache` from that handler — otherwise the change won't take
 * effect for up to a year.
 *
 * This used to be a second, hand-rolled KV cache beside `readThroughCache` — no
 * L1, no rate-limit retry on invalidation, a tombstone protocol of its own. It
 * is now a key scheme over `getOrSetCached` / `invalidateCached`, so the one
 * helper owns every cache: the L1 hit that saves a KV read per request on a hot
 * key, the KV-unbound fallthrough, and the retry that makes an invalidation hold.
 */

import type { Env } from '../../env';
import { INVALIDATE_WITH_LKG, OUTAGE_STALE_TTL_SECONDS, getOrSetCached, invalidateCached, peekCached, setCached } from '../cache/readThroughCache';
import { invalidateCachedStrictAfterRevoke } from '../cache/invalidateAfterDelete';

/** 365 days. Long-lived because mutations invalidate explicitly. */
const TTL_SECONDS = 365 * 24 * 60 * 60;
/**
 * Short TTL for the JWT membership path. Unlike `bfk_*`/`clk_*` keys (whose every
 * auth-affecting mutation calls `invalidateKeyCache`), tenant_members rows are
 * mutated from many scattered sites (TenantRepository.save replace-all,
 * admin role-change / demote / remove). There is no single membership-change
 * hook to invalidate from, so this path self-heals via a short TTL instead:
 * a removed/demoted member keeps cached access for at most this window.
 */
export const JWT_TTL_SECONDS = 60;
/**
 * A REJECTION for a `bfk`/`clk` key lives only this long (60 s is Workers KV's
 * minimum). The positive TTL is a year because mutations invalidate it; a negative
 * has no mint hook (a typo'd key stays dead, a freshly provisioned one must not
 * stay "invalid" for a year) and random-key spraying must not mint year-long KV
 * entries. Revoke/deactivate still write the rejection through the loader.
 */
export const NEGATIVE_TTL_SECONDS = 60;
const NEGATIVE_L1_TTL_MS = 15_000;
/** In-isolate freshness. The JWT path's L1 is shorter than its KV TTL so a
 *  membership change never outlives the self-heal window by an L1 hit. */
const L1_TTL_MS = 30_000;
const JWT_L1_TTL_MS = 15_000;

export type KeyCacheType = 'bfk' | 'clk' | 'jwt';

/** What the loader returns; gateway auth uses this to populate TenantAccess. */
export type ResolvedKey =
  | { ok: true;  payload: Record<string, unknown> }
  | { ok: false; reason: string };

/**
 * Schema version of the CACHED VALUE shape, per key type. Bump one of these when the
 * payload a loader writes gains a field the auth path now depends on — the version is
 * part of the cache key, so every pre-bump entry is orphaned instead of being served.
 *
 * WHY this exists: `bfk` payloads gained `createdByUserId` in api 2026.9.23 (the key
 * acts as the member who minted it). Entries written before that release carry no such
 * field, and with the 365-day TTL above there is nothing to expire them — so
 * `requireTenantAccess` read `creator` as null and fell to the anonymous DEVELOPER
 * floor. The symptom is "403 manager role required" from your OWN workspace, as the
 * owner, for up to a year, with no mutation to invalidate from (the key was never
 * revoked or edited — only the code that reads it changed).
 *
 * Only versions > 1 emit a segment, so `clk`/`jwt` keys stay byte-identical to what is
 * already in KV and keep their hits across this deploy.
 *
 * bfk v4: the payload gained `adminIssued` (migration 1415). A v3 entry has no such field and
 * would read as "not admin-issued", killing every working admin-console key for a year.
 */
const KEY_CACHE_SCHEMA: Record<KeyCacheType, number> = { bfk: 4, clk: 1, jwt: 1 };

/**
 * The ONE spelling of a key-resolution cache key — read AND invalidated through this,
 * so a version bump above reaches both halves without any caller changing.
 */
export function keyCacheKey(keyType: KeyCacheType, hash: string): string {
  return keyCacheKeyAt(keyType, hash, KEY_CACHE_SCHEMA[keyType] ?? 1);
}

function keyCacheKeyAt(keyType: KeyCacheType, hash: string, version: number): string {
  const versionSegment = version > 1 ? `v${version}:` : '';
  return `auth:${keyType}:${versionSegment}${hash}`;
}

/**
 * The bfk schema version the current one replaced (v3, before migration 1415's `adminIssued`).
 * {@link invalidateKeyCache} drops that key too, so if this release is rolled back the v3 reader
 * cannot serve a key that was revoked while v4 was live. KEEP THIS FOR ONE RELEASE ONLY: delete it
 * (and its use below) in the release after the one that shipped bfk v4.
 */
const PREVIOUS_BFK_SCHEMA = 3;

/**
 * Look up a key, consulting the cache first. `loader` is called on a miss (or
 * when no KV is bound and the L1 has aged out) and its result is cached under
 * the regime for `keyType`.
 */
export async function resolveKeyCached(
  env: Env,
  keyType: KeyCacheType,
  hash: string,
  loader: () => Promise<ResolvedKey>,
): Promise<ResolvedKey> {
  const jwt = keyType === 'jwt';
  if (jwt) {
    return getOrSetCached(env, keyCacheKey(keyType, hash), loader, {
      kvTtlSeconds: JWT_TTL_SECONDS,
      l1TtlMs: JWT_L1_TTL_MS,
      // Last-known-good through a core-DB outage; every membership write drops this key
      // (`membershipChanged` / `invalidateJwtMembershipCache`), so a removal is never served stale.
      staleOnUnavailableSeconds: OUTAGE_STALE_TTL_SECONDS,
    });
  }
  // The TTL depends on the loaded VALUE (positive = a year, rejection = seconds),
  // which getOrSetCached cannot express — so peek, load, then set with the right one.
  const key = keyCacheKey(keyType, hash);
  const hit = await peekCached<ResolvedKey>(env, key);
  if (hit) return hit;
  const resolved = await loader();
  await setCached(env, key, resolved, resolved.ok
    ? { kvTtlSeconds: TTL_SECONDS, l1TtlMs: L1_TTL_MS }
    : { kvTtlSeconds: NEGATIVE_TTL_SECONDS, l1TtlMs: NEGATIVE_L1_TTL_MS });
  return resolved;
}

/**
 * Invalidate a key's cache entry — both layers. Call after revocation so the next
 * request re-loads from the DB (which then sees the `revoked_at` timestamp and
 * caches the correct "rejected" state) instead of honouring a stale "valid"
 * entry for up to TTL_SECONDS.
 */
export async function invalidateKeyCache(env: Env, keyType: KeyCacheType, hash: string): Promise<void> {
  // Only the jwt regime reads with `staleOnUnavailableSeconds`, so only it has an lkg copy.
  await invalidateCached(env, keyCacheKey(keyType, hash), keyType === 'jwt' ? INVALIDATE_WITH_LKG : undefined);
  // Rollback safety for one release (see PREVIOUS_BFK_SCHEMA).
  if (keyType === 'bfk') await invalidateCached(env, keyCacheKeyAt('bfk', hash, PREVIOUS_BFK_SCHEMA));
}

/**
 * Invalidate an agentHost (`clk_*` / `bfa_*`) key's auth cache entry.
 *
 * AgentHost keys are always cached under the `'clk'` keyType, and every agentHost
 * mutation has the same null-hash guard (a row may carry a NULL `apiKeyHash`).
 * This is the single shared seam so the keyType + guard never drift across the
 * repo/service/route call sites that change an agentHost's auth-affecting state
 * (status, daily limit, deletion). No-ops when the hash is absent.
 */
export async function invalidateAgentHostKeyCache(env: Env, apiKeyHash: string | null | undefined): Promise<void> {
  if (!apiKeyHash) return;
  await invalidateKeyCache(env, 'clk', apiKeyHash);
}

/**
 * Cache key for a JWT membership resolution: `auth:jwt:<sha256(tenantId:userId)>`.
 * Shared seam so the hashing scheme can't drift between the resolver and any
 * future invalidation call site. The cache value is keyed on tenant+user (not
 * the raw token) so every JWT the user holds for that tenant shares one entry.
 */
export function jwtMembershipHash(tenantId: number, userId: string): string {
  return `${tenantId}:${userId}`;
}

/**
 * Invalidate the cached JWT membership resolution for a (tenant, user) pair.
 * The JWT path self-heals via a short TTL, so calling this is an *optional*
 * fast-path: wire it into a membership mutation when you want the change to
 * take effect immediately instead of after `JWT_TTL_SECONDS`. Safe to no-op.
 */
export async function invalidateJwtMembershipCache(
  env: Env,
  tenantId: number,
  userId: string,
  /** `revoke` (remove / deactivate / demote): STRICT — the entry is served as last-known-good
   *  through a database outage, so a failed delete must surface, not leave access for days.
   *  `grant` (add / create): a stale entry only under-grants, so a failed delete is reported. */
  change: 'grant' | 'revoke' = 'revoke',
): Promise<void> {
  const key = keyCacheKey('jwt', jwtMembershipHash(tenantId, userId));
  // A revoke closes the cross-isolate late-write race too (see LATE_WRITE_RECHECK_MS).
  if (change === 'revoke') await invalidateCachedStrictAfterRevoke(env, key);
  else await invalidateCached(env, key, INVALIDATE_WITH_LKG);
}
