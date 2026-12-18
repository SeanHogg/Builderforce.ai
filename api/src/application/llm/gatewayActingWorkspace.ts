/**
 * Which workspace a `bfk_*` key acts in for a request, and the membership read behind
 * gateway auth. Carved out of `gatewayAccess`.
 */
import type { Context } from 'hono';
import { eq } from 'drizzle-orm';
import { GATEWAY_WORKSPACE_HEADER } from '@builderforce/device-auth';
import { users } from '../../infrastructure/database/schema';
import { usageLimitsExemptSql } from '../../infrastructure/database/usageLimitsExemptSql';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { adminIssuerCacheKey } from '../../infrastructure/auth/superadminFlag';
import type { HonoEnv } from '../../env';
import { requestDb } from '../shared/dbHandle';
import { keyMayActInOtherWorkspace } from './tenantApiKeyService';
import type { Db } from '../../infrastructure/database/connection';
import { resolveTenantMembership, type ResolvedMembership } from '../auth/tenantMembership';
import { TenantAccessError } from './gatewayAccessTypes';
import { loadTenantApiKey } from './gatewayTenantApiKeyLoader';

/**
 * THE membership read behind gateway auth: is this user an active member of this
 * tenant, are they a superadmin, and what is their role. Delegates to the ONE cached
 * resolver (`application/auth/tenantMembership`) that `authMiddleware` also uses, so
 * the gateway and every `/api/*` route can never disagree about who a member is.
 *
 * Shared by the JWT path (which reads the superadmin flag) and the `bfk_*` path (which
 * reads the key creator's role).
 */
export function resolveMembership(c: Context<HonoEnv>, tenantId: number, userId: string): Promise<ResolvedMembership | null> {
  return resolveTenantMembership(c.env, () => requestDb(c), tenantId, userId);
}

/** The live standing of an admin-issued key's creator, who is NOT a member of the workspace the key acts in. */
export interface AdminIssuerStanding {
  /** The issuer's own plan usage-limit verdict (`usageLimitsExemptSql`) — never an authority signal. */
  limitsExempt: boolean;
}

/** KV TTL of the issuer verdict: the KV floor, the same window as `resolveIsSuperadmin`. */
const ADMIN_ISSUER_TTL_SECONDS = 60;
const ADMIN_ISSUER_L1_TTL_MS = 15_000;

/** The key whose non-member creator is asked to vouch for it. */
export interface AdminIssuedKey {
  createdByUserId: string;
  /** `tenant_api_keys.admin_issued`: minted from the admin console (migration 1415). */
  adminIssued?: boolean | null;
}

/**
 * Does this key's creator — who is NOT a member of the workspace — still vouch for it? Only
 * for a key MINTED FROM THE ADMIN CONSOLE (`adminIssued`, set by `createPlatformTenantApiKeyRoutes`
 * for a customer workspace the admin does not belong to), and only while that creator is a live
 * platform superadmin who has not been suspended. Any other key of a non-member — a member key
 * whose creator was removed from the workspace, superadmin or not — gets `null` without a read:
 * removal revokes it. The standing is read LIVE from `users` (cached 60 s under
 * {@link adminIssuerCacheKey}, dropped by every writer of it), never from the key's year-long
 * cached envelope. `null` = the caller refuses the key.
 */
export async function resolveAdminIssuer(c: Context<HonoEnv>, key: AdminIssuedKey): Promise<AdminIssuerStanding | null> {
  if (key.adminIssued !== true) return null;
  const userId = key.createdByUserId;
  const verdict = await getOrSetCached<AdminIssuerStanding | { none: true }>(
    c.env,
    adminIssuerCacheKey(userId),
    async () => {
      const [row] = await requestDb(c)
        .select({ isSuperadmin: users.isSuperadmin, isSuspended: users.isSuspended, limitsExempt: usageLimitsExemptSql() })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!row || row.isSuperadmin !== true || row.isSuspended === true) return { none: true };
      return { limitsExempt: row.limitsExempt === true };
    },
    { kvTtlSeconds: ADMIN_ISSUER_TTL_SECONDS, l1TtlMs: ADMIN_ISSUER_L1_TTL_MS },
  );
  return 'none' in verdict ? null : { limitsExempt: verdict.limitsExempt === true };
}

/** Request header a `bfk_*` caller sets to act in a workspace other than the key's own. */
export const WORKSPACE_HEADER = GATEWAY_WORKSPACE_HEADER;

/** The workspace the caller names in {@link WORKSPACE_HEADER} when it differs from the key's
 *  own tenant; `null` when the header is absent, empty or the key's tenant (the default). */
export function requestedWorkspace(c: Context<HonoEnv>, keyTenantId: number): string | null {
  const raw = (c.req.header(WORKSPACE_HEADER) ?? '').trim();
  return raw === '' || raw === String(keyTenantId) ? null : raw;
}

export type ActingKey = {
  tenantId: number;
  createdByUserId?: string | null;
  scopes?: string[] | null;
  allowedOrigins?: string[] | null;
  /** The device-flow app the key was issued to (`tenant_api_keys.client`). */
  client?: string | null;
};

/**
 * What a derived editor session's key (the JWT `kid`) allows RIGHT NOW, read live through
 * the same loader as gateway auth: `valid` = it exists, is not revoked and was minted by
 * `userId` (so a revoked key cannot keep renewing JWTs); `mayRescope` = it also passes the
 * editor-key bar ({@link keyMayActInOtherWorkspace}) the gateway applies to
 * `x-builderforce-workspace`, so the workspace picker can never offer a workspace the
 * gateway will refuse.
 */
export async function resolveEditorKeySession(
  db: Db,
  keyId: string,
  userId: string,
): Promise<{ valid: boolean; mayRescope: boolean }> {
  const resolved = await loadTenantApiKey(db, { id: keyId });
  if (!resolved.ok) return { valid: false, mayRescope: false };
  const key = resolved.payload as ActingKey;
  if (key.createdByUserId !== userId) return { valid: false, mayRescope: false };
  return { valid: true, mayRescope: keyMayActInOtherWorkspace(key) };
}

/**
 * THE tenant a `bfk_*` key acts as for this request, plus the acting member's membership
 * there. A key is a person's editor credential bound to ONE tenant, but that person may
 * select another workspace they belong to; the editor then names it in
 * {@link WORKSPACE_HEADER}. Honoured ONLY for an UNRESTRICTED, server-only, device-flow
 * (editor) key whose creator is an active member of the target — the same bar as
 * `/api/auth/tenant-api-key-token` (`keyMayActAsMember`), so a scoped site key, a
 * browser key or a hand-made integration key can never be turned into a member session
 * in another tenant. Anything else is a hard 403 — silently falling back to the key's
 * tenant is what made BYO/platform tools run against the wrong workspace.
 */
export async function resolveKeyActingTenant(
  c: Context<HonoEnv>,
  key: ActingKey,
): Promise<{ tenantId: number; membership: ResolvedMembership | null }> {
  const raw = requestedWorkspace(c, key.tenantId);
  const creator = key.createdByUserId ?? null;
  if (raw === null) {
    return { tenantId: key.tenantId, membership: creator ? await resolveMembership(c, key.tenantId, creator) : null };
  }
  const target = /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(target)) {
    throw new TenantAccessError(400, 'workspace_invalid', `Invalid ${WORKSPACE_HEADER} header '${raw}'.`);
  }
  if (!keyMayActInOtherWorkspace(key)) {
    throw new TenantAccessError(
      403,
      'editor_key_required',
      'Only an unrestricted, server-only editor key issued by device sign-in can act in another workspace.',
    );
  }
  const membership = await resolveMembership(c, target, key.createdByUserId as string);
  if (!membership) {
    throw new TenantAccessError(
      403,
      'workspace_not_member',
      `This API key's owner is not an active member of workspace ${target}, so it cannot act there.`,
    );
  }
  return { tenantId: target, membership };
}
