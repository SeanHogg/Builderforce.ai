/**
 * Cross-tenant operational view of durable Canvases. Invitations are nested with
 * their Session so support/growth can trace the invited address through pending,
 * accepted, expired, and revoked states without treating an invite as newsletter
 * consent.
 */
import { sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { sessionMemberCountSql } from '../creation/sessionMembers';

export async function listCreationSessions(db: Db): Promise<unknown[]> {
  const rows = await db.execute(sql`
    SELECT
      cs.id,
      cs.tenant_id AS "tenantId",
      t.name AS "tenantName",
      cs.segment_id AS "segmentId",
      cs.title,
      cs.status,
      cs.canvas_revision AS "revision",
      cs.created_at AS "createdAt",
      cs.last_activity_at AS "lastActivityAt",
      creator.email AS "creatorEmail",
      (SELECT COUNT(*)::int FROM creation_session_objects cso WHERE cso.session_id = cs.id) AS "objectCount",
      ${sessionMemberCountSql(sql.raw('cs.id'), sql.raw('cs.tenant_id'))} AS "memberCount",
      COALESCE((
        SELECT JSONB_AGG(JSONB_BUILD_OBJECT(
          'id', csi.id,
          'email', csi.email,
          'role', csi.role,
          'createdAt', csi.created_at,
          'expiresAt', csi.expires_at,
          'acceptedAt', csi.accepted_at,
          'revokedAt', csi.revoked_at
        ) ORDER BY csi.created_at DESC)
        FROM invitations csi
        JOIN objects o ON o.id = csi.object_id
        WHERE csi.kind = 'session'
          AND o.kind = 'creation_session'
          AND o.ref_id = cs.id::text
          AND o.tenant_id = cs.tenant_id
      ), '[]'::jsonb) AS invitations
    FROM creation_sessions cs
    JOIN tenants t ON t.id = cs.tenant_id
    LEFT JOIN users creator ON creator.id = cs.created_by
    ORDER BY cs.last_activity_at DESC
    LIMIT 500
  `);
  return rows.rows;
}
