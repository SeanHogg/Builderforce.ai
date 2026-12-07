/**
 * Single source of truth for sensitive-action audit trails.
 *
 * Any superadmin/elevated action that mutates billing/permissions OR reads
 * sensitive captured data (LLM trace bodies, stored credentials) writes one
 * `admin_audit_log` row through here, so the forensic trail has a consistent
 * shape and one insert path. Previously the only writer was a closure local to
 * adminRoutes; other routes (e.g. QA credential-secret reads) had no trail.
 */
import { adminAuditLog } from '../database/schema';
import type { Db } from '../database/connection';

export interface AdminAuditOpts {
  /**
   * A caller-minted row id, for an action that must reference its own audit row
   * (e.g. the Insights credit grant's ledger reference `replay-grant:<audit id>`).
   * Omitted → the database default.
   */
  id?: string;
  targetUserId?: string | null;
  tenantId?: number | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  /** With a caller-minted `id`: a row already written under it makes this write a no-op (a replayed action is audited once). */
  onceById?: boolean;
}

/** Insert one `admin_audit_log` row. Errors propagate to the caller — audit a
 *  sensitive action on the same path that performs it. */
export async function writeAdminAudit(
  db: Db,
  event: string,
  actorId: string | null,
  opts: AdminAuditOpts = {},
): Promise<void> {
  const insert = db.insert(adminAuditLog).values({
    ...(opts.id ? { id: opts.id } : {}),
    event,
    actorId:      actorId ?? null,
    targetUserId: opts.targetUserId ?? null,
    tenantId:     opts.tenantId ?? null,
    metadata:     opts.metadata ?? {},
    ipAddress:    opts.ipAddress ?? null,
  });
  await (opts.id && opts.onceById ? insert.onConflictDoNothing({ target: adminAuditLog.id }) : insert);
}
