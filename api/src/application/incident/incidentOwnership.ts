import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { escalationLevels, escalationPolicies, monitoringBoards, onCallRotations } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';

type IncidentConfig = typeof escalationLevels | typeof escalationPolicies | typeof monitoringBoards | typeof onCallRotations;

export async function ownsIncidentConfig(db: Db, table: IncidentConfig, tenantId: number, id: string): Promise<boolean> {
  const [row] = await db.select({ id: table.id }).from(table).where(scopedToTenant(table, tenantId, eq(table.id, id))).limit(1);
  return !!row;
}

export async function deleteIncidentConfig(db: Db, table: IncidentConfig, tenantId: number, id: string): Promise<void> {
  await db.delete(table).where(scopedToTenant(table, tenantId, eq(table.id, id)));
}
