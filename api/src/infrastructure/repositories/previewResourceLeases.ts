import { sql } from 'drizzle-orm';
import type { ResourceBudget } from '@builderforce/app-detect/manifest';
import type { Db } from '../database/connection';

export interface PreviewLeaseKey {
  tenantId: number;
  projectId: number;
  leaseId: string;
  ownerId: string;
}

export async function reservePreviewResources(db: Db, key: PreviewLeaseKey, budget: ResourceBudget, priorOwner?: string) {
  const { rows } = await db.execute(sql`SELECT outcome, valid_until AS "validUntil" FROM preview_reserve_resources(
    ${key.tenantId}::bigint, ${key.projectId}::bigint, ${key.leaseId}::uuid, ${key.ownerId}::uuid, ${priorOwner ?? null}::uuid,
    ${budget.cpuMillis}::integer, ${budget.memoryMiB}::integer, ${budget.wallSeconds}::integer, ${budget.storageMiB}::integer)`);
  return rows[0] as { outcome: 'admitted' | 'quota' | 'unavailable'; validUntil: string | null };
}

export async function releasePreviewResources(db: Db, key: PreviewLeaseKey): Promise<void> {
  await db.execute(sql`UPDATE preview_resource_leases SET released = true WHERE lease_id = ${key.leaseId}::uuid
    AND tenant_id = ${key.tenantId} AND project_id = ${key.projectId} AND owner_id = ${key.ownerId}::uuid AND NOT released`);
}
