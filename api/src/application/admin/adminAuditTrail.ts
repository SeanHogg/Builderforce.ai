/**
 * The application-layer entry to the admin audit trail, so the admin routes record a
 * sensitive action without importing the infrastructure writer themselves.
 */
import type { Db } from '../../infrastructure/database/connection';
import { writeAdminAudit, type AdminAuditOpts } from '../../infrastructure/audit/adminAudit';

export type { AdminAuditOpts };

/** Insert one `admin_audit_log` row for `actorId`. Errors propagate, as with the writer. */
export function recordAdminAudit(db: Db, event: string, actorId: string | null, opts: AdminAuditOpts = {}): Promise<void> {
  return writeAdminAudit(db, event, actorId, opts);
}
