/**
 * Superadmin project governance: every project with its governance policy (the
 * Governance tab) and the policy update.
 */
import { desc, eq } from 'drizzle-orm';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import { projects, tenants } from '../../infrastructure/database/schema';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';

/** All projects, most recently updated first, with their tenant's name. */
export async function listProjectsForGovernance(db: Db) {
  const rows = await db
    .select({
      id:         projects.id,
      name:       projects.name,
      tenantId:   projects.tenantId,
      governance: projects.governance,
      updatedAt:  projects.updatedAt,
      tenantName: tenants.name,
    })
    .from(projects)
    .leftJoin(tenants, eq(projects.tenantId, tenants.id))
    .orderBy(desc(projects.updatedAt)).limit(LIST_ROW_CAP);
  return rows.map((r) => ({
    id:         r.id,
    name:       r.name,
    tenantId:   r.tenantId,
    tenantName: r.tenantName ?? null,
    governance: r.governance ?? null,
    updatedAt:  r.updatedAt?.toISOString() ?? null,
  }));
}

/** Replace a project's governance policy (null clears it); null when the project does not exist. */
export async function updateProjectGovernance(db: Db, projectId: number, governance: string | null | undefined) {
  const [updated] = await db
    .update(projects)
    .set({ governance: governance ?? null, updatedAt: new Date() })
    .where(acrossTenants(projects, 'platform_admin', eq(projects.id, projectId)))
    .returning({ id: projects.id, name: projects.name, governance: projects.governance });
  if (!updated) return null;
  return { id: updated.id, name: updated.name, governance: updated.governance ?? null };
}
