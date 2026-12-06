/**
 * Container minutes USED, per day: what the `container_minutes` consumption meter fills
 * against. The same ledger account and denomination `usedContainerMinutes` (the gate's
 * month total) reads, cut by day.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { DailyCount } from '../shared/dailyTenantCounts';
import { CONTAINER_MINUTES } from '../kernel/denominations';
import { dailyLedgerSpend } from '../kernel/dailyLedgerSpend';
import { workspaceAccount } from '../kernel/ledgerAccount';

/** Minutes the workspace's containers ran per UTC day since `since` (sparse). */
export function dailyTenantContainerMinutes(db: Db, tenantId: number, since: Date): Promise<DailyCount[]> {
  return dailyLedgerSpend(db, { tenantId, account: workspaceAccount(tenantId), denomination: CONTAINER_MINUTES, since });
}
