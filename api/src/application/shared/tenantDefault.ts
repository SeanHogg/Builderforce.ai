import { eq } from 'drizzle-orm';
import { inTransaction, type Db } from '../../infrastructure/database/connection';
import { brandKits, riIcps } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';

type DefaultTable = typeof brandKits | typeof riIcps;

export function replaceDefault<T extends DefaultTable>(db: Db, table: T, tenantId: number, id: number): Promise<T['$inferSelect'] | undefined>;
export function replaceDefault(db: Db, table: DefaultTable, tenantId: number, id: number): Promise<DefaultTable['$inferSelect'] | undefined> {
  return inTransaction(db, async (tx) => {
    await tx.update(table).set({ isDefault: false, updatedAt: new Date() })
      .where(scopedToTenant(table, tenantId, eq(table.isDefault, true)));
    const [row] = await tx.update(table).set({ isDefault: true, updatedAt: new Date() })
      .where(scopedToTenant(table, tenantId, eq(table.id, id))).returning();
    return row;
  });
}
