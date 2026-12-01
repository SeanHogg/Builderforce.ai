import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { ResourceBudget } from '@builderforce/app-detect/manifest';
import { previewResourceLeases, previewResourceLimits } from '../database/schema/platform';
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
  await db.update(previewResourceLeases).set({ released: true }).where(and(
    eq(previewResourceLeases.leaseId, key.leaseId), eq(previewResourceLeases.tenantId, key.tenantId),
    eq(previewResourceLeases.projectId, key.projectId), eq(previewResourceLeases.ownerId, key.ownerId),
    eq(previewResourceLeases.released, false),
  ));
}

/** Return the caller's configured quota on a refusal, falling back to the tenant default. */
export async function previewTenantLimit(db: Db, tenantId: number): Promise<ResourceBudget | undefined> {
  const t = previewResourceLimits;
  const [limit] = await db.select({
    cpuMillis: t.cpuMillis, memoryMiB: t.memoryMiB, wallSeconds: t.wallSeconds, storageMiB: t.storageMiB,
  }).from(t).where(inArray(t.tenantId, [tenantId, -1])).orderBy(desc(t.tenantId)).limit(1);
  return limit;
}
