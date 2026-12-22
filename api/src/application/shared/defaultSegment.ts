import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { segments } from '../../infrastructure/database/schema';

export async function tenantDefaultSegmentId(db: Db, tenantId: number): Promise<string | null> {
  const [row] = await db.select({ id: segments.id }).from(segments)
    .where(and(eq(segments.tenantId, tenantId), eq(segments.isDefault, true))).limit(1);
  return row?.id ?? null;
}
