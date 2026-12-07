/**
 * "Sync now" for a workspace's board integrations: the manual half of the `board-sync` event
 * operation (docs/specs/zero-cost-platform.md §3.1), scoped to ONE tenant.
 *
 * It goes through `runOperation` like every other start of `board-sync`, so the run honours the
 * operator's switch, is recorded on the Operations page, and polls + drains exactly what the
 * webhook-triggered run would, limited to this tenant's active connections.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { OperationRunResult } from '@builderforce/operations-contract';
import { runOperation } from '../operations/runOperation';

export const BOARD_SYNC_OPERATION = 'board-sync';

export async function syncTenantBoardsNow(
  env: Env,
  db: Db,
  tenantId: number,
  actorUserId: string | null,
): Promise<OperationRunResult> {
  const { detail: _detail, ...result } = await runOperation(BOARD_SYNC_OPERATION, {
    env, db, actorUserId, trigger: 'manual', params: { tenantId },
  });
  return result;
}
