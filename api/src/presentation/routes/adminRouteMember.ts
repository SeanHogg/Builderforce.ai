import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb, type DbHandle } from '../../application/shared/dbHandle';
import { isActiveTenantMember } from '../../application/tenant/tenantRoles';
import { parseTenantId } from './adminRouteParams';

export interface TenantMemberTarget {
  db: DbHandle;
  tenantId: number;
  userId: string;
}

/**
 * The shared gate of every `/security/users/:userId/...` route: `?tenantId=` and
 * `:userId` must be present (400) and the user an active member of that tenant (404).
 * `precheck` runs after the params and before the membership lookup, for a route's
 * own body validation, so the 400s keep their original order ahead of the 404.
 * Returns the error Response to hand back, or the resolved target.
 */
export async function resolveTenantMember(
  c: Context<HonoEnv>,
  precheck?: () => Response | null,
): Promise<Response | TenantMemberTarget> {
  const db = requestDb(c);
  const tenantId = parseTenantId(c.req.query('tenantId'));
  const userId = c.req.param('userId');
  if (!tenantId) return c.json({ error: 'tenantId is required' }, 400);
  if (!userId) return c.json({ error: 'userId is required' }, 400);
  const invalid = precheck?.();
  if (invalid) return invalid;
  if (!(await isActiveTenantMember(db, tenantId, userId))) {
    return c.json({ error: 'User is not an active member of this tenant' }, 404);
  }
  return { db, tenantId, userId };
}
