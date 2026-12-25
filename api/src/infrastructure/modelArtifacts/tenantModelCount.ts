/** How many models a tenant holds, whatever a bounded list of them answers. */
import { count, eq } from 'drizzle-orm';
import type { Db } from '../database/connection';
import { tenantModels } from '../database/schema';

export async function countTenantModels(db: Db, tenantId: number): Promise<number> {
  const [all] = await db.select({ total: count() }).from(tenantModels).where(eq(tenantModels.tenantId, tenantId));
  return all?.total ?? 0;
}
