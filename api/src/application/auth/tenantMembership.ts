/**
 * THE cached tenant-membership read — "is this user an ACTIVE member of this tenant,
 * what is their CURRENT role, are they a platform superadmin, and are they exempt from plan
 * usage limits?"
 *
 * One read, two consumers, so they can never disagree about who a member is:
 *   - the LLM gateway (`application/llm/gatewayAccess`) — JWT callers, and the
 *     creator of a `bfk_*` key;
 *   - `authMiddleware` — every `/api/*` request bearing a workspace JWT, which until
 *     this existed trusted the token's `tid`/`role` for its whole lifetime.
 *
 * Served through `keyResolutionCache`'s `jwt` regime: keyed on tenant+user (every
 * token the user holds for that tenant shares one entry), 60 s KV / 15 s L1. A
 * removed or demoted member therefore loses access within that window at worst, and
 * immediately where the write path announces it through THE membership mutation
 * hook, `application/tenant/membershipChanged` — which every member remove / role
 * change (`TenantService`, the admin role route, the demo seeder) and tenant delete
 * already call, and which drops exactly this entry. Warm path: zero Neon round trips.
 */

import { and, eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tenantMembers, users } from '../../infrastructure/database/schema';
import { TenantRole, ROLE_ORDER, parseTenantRole } from '../../domain/shared/types';
import { jwtMembershipHash, resolveKeyCached } from '../../infrastructure/auth/keyResolutionCache';
import { usageLimitsExemptSql } from '../../infrastructure/database/usageLimitsExemptSql';
import { isServiceAccount } from '../../domain/tenant/serviceAccount';

/** A member's standing in a tenant, as the membership resolver answers it. */
export interface ResolvedMembership {
  /** Platform AUTHORITY (admin surfaces, mediation, …). */
  isSuperadmin: boolean;
  /** Exempt from plan USAGE LIMITS and their upgrade walls (`domain/tenant/usageLimitsExempt`:
   *  the admin-set override, defaulting to `isSuperadmin`). Never an authority signal. */
  limitsExempt: boolean;
  /** The member's CURRENT role in this tenant — a value the vocabulary knows, or null. */
  role: TenantRole | null;
  /** A platform service account (the QA agent, AUTH-G025): exempt from the person-only gates (terms). */
  isService?: true;
}

/**
 * Resolve (tenant, user) membership, cache first. Returns null when the user is not an
 * ACTIVE member, or is a suspended user (`users.is_suspended`). `loadDb` is called only on a
 * miss, so a warm hit opens no client.
 */
export async function resolveTenantMembership(
  env: Env,
  loadDb: () => Db,
  tenantId: number,
  userId: string,
): Promise<ResolvedMembership | null> {
  const resolved = await resolveKeyCached(env, 'jwt', jwtMembershipHash(tenantId, userId), async () => {
    const [membership] = await loadDb()
      .select({
        userId: tenantMembers.userId,
        role: tenantMembers.role,
        seatKind: tenantMembers.seatKind,
        isSuperadmin: users.isSuperadmin,
        isSuspended: users.isSuspended,
        limitsExempt: usageLimitsExemptSql(),
      })
      .from(tenantMembers)
      .innerJoin(users, eq(users.id, tenantMembers.userId))
      .where(and(
        eq(tenantMembers.tenantId, tenantId),
        eq(tenantMembers.userId, userId),
        eq(tenantMembers.isActive, true),
      ))
      .limit(1);
    if (!membership) return { ok: false, reason: 'User is not an active member of this tenant' };
    // A suspended user has NO membership anywhere: their keys and tokens stop with the suspension
    // (`setUserSuspended` drops this entry), whatever their member row still says.
    if (membership.isSuspended === true) return { ok: false, reason: 'User is suspended' };
    return {
      ok: true,
      payload: {
        isSuperadmin: membership.isSuperadmin === true,
        limitsExempt: membership.limitsExempt === true,
        role: parseTenantRole(membership.role),
        isService: isServiceAccount({ seatKind: membership.seatKind }),
      },
    };
  });
  if (!resolved.ok) return null;
  const payload = resolved.payload as { isSuperadmin?: unknown; limitsExempt?: unknown; role?: unknown; isService?: unknown };
  const isSuperadmin = payload.isSuperadmin === true;
  // An entry cached before `limitsExempt` existed carries no such field: it reads as the
  // default rule (exempt iff superadmin) — the same answer the gates gave when it was cached.
  // The token gate re-reads the acting user fresh anyway, so a stale `false` never walls anyone.
  const limitsExempt = typeof payload.limitsExempt === 'boolean' ? payload.limitsExempt : isSuperadmin;
  // Present only for a service account; an entry cached before `isService` existed reads as a person, as it always was.
  return { isSuperadmin, limitsExempt, role: parseTenantRole(payload.role), ...(payload.isService === true ? { isService: true as const } : {}) };
}

/**
 * The role a request runs with: the LOWER of what the token claims and what the
 * membership says NOW. A demotion bites on the next request; a promotion never
 * silently elevates an already-issued token (the member re-selects the workspace to
 * pick it up). An unknown token role or an unknown membership role changes nothing —
 * the token's claim stands, exactly as before this check existed.
 */
export function effectiveTenantRole(tokenRole: TenantRole, memberRole: TenantRole | null): TenantRole {
  if (memberRole === null) return tokenRole;
  const claimed = ROLE_ORDER.indexOf(tokenRole);
  if (claimed < 0) return tokenRole;
  return ROLE_ORDER.indexOf(memberRole) < claimed ? memberRole : tokenRole;
}
