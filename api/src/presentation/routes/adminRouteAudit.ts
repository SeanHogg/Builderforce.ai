/**
 * The one admin-route audit call: reads the actor and the caller's IP from the
 * request context, so a route states only the event and its facts. Replaces the
 * hand-written `writeAdminAudit(db, event, c.get('userId') as string, { ...,
 * ipAddress: getClientIp(c) })` repeated across the admin routes.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { recordAdminAudit, type AdminAuditOpts } from '../../application/admin/adminAuditTrail';
import { getClientIp } from '../middleware/requestClaims';

/** The authenticated superadmin's user id. */
export function adminActorId(c: Context<HonoEnv>): string {
  return c.get('userId') as string;
}

/** Write one audit row for the calling admin, stamped with the caller's IP unless `opts` carries one. */
export function auditAdmin(
  c: Context<HonoEnv>,
  event: string,
  opts: AdminAuditOpts = {},
): Promise<void> {
  return recordAdminAudit(requestDb(c), event, adminActorId(c), { ipAddress: getClientIp(c), ...opts });
}

/** Like {@link auditAdmin} but records NO caller IP — for the audit rows that never carried one. */
export function auditAdminNoIp(
  c: Context<HonoEnv>,
  event: string,
  opts: AdminAuditOpts = {},
): Promise<void> {
  return recordAdminAudit(requestDb(c), event, adminActorId(c), opts);
}
