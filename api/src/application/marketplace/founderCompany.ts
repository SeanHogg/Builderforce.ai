import { desc } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { companies } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';

/** Newest company in the workspace. Enrolment needs the id, not only the stage. */
export async function founderCompanyId(db: Db, tenantId: number): Promise<number | null> {
  const [company] = await db
    .select({ id: companies.id })
    .from(companies)
    .where(scopedToTenant(companies, tenantId))
    .orderBy(desc(companies.updatedAt))
    .limit(1);
  return company?.id ?? null;
}
