/**
 * Composition — the production `SyncStores` for a request's database handle.
 *
 * Wires the ONE Drizzle adapter (`infrastructure/repositories/SyncRepository`)
 * with the importer factory (bound per transaction) and the cross-context
 * reference reader, which reuses each context's own tenant gate rather than a
 * sync-local copy: project ownership (`projectOwnership.projectInTenant`), task
 * ownership (`tenantScope.taskProjectIfInTenant`), and active membership
 * (`tenantRoles.isActiveTenantMember`), and chat ownership (`brainChatGuards.chatOwnedBy`). The usage importer writes through the
 * usage ledger port (`syncUsageLedger`), which needs `env` for its own database.
 */

import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { syncUsageLedger } from './syncUsageLedger';
import { syncStepStore } from './syncStepStore';
import { syncRunOutcomeStore } from '../runOutcomes/importSyncedRunOutcome';
import { runDeltaEvidenceStore } from '../runDelta/runDeltaEvidence';
import { bumpRunDeltaReads } from '../runDelta/runDeltaReads';
import { scopedToTenant, taskProjectIfInTenant } from '../../infrastructure/database/tenantScope';
import { eq } from 'drizzle-orm';
import { tasks } from '../../infrastructure/database/schema';
import { TaskType } from '../../domain/shared/types';
import { SecurityTicketAccessService } from '../security/SecurityTicketAccessService';
import { ticketViewerFor } from '../security/resolveTicketViewer';
import { createSyncRepository } from '../../infrastructure/repositories/SyncRepository';
import { chatOwnedBy } from '../brain/brainChatGuards';
import { projectInTenant } from '../project/projectOwnership';
import { isActiveTenantMember } from '../tenant/tenantRoles';
import { namedSyncImporters } from './importers/namedSyncImporters';
import { pruneBoardHistory } from '../creation/boardHistoryCap';
import { boardSnapshotScheduler, previousBoardObjects } from '../creation/boardSnapshotWriter';
import { worldMarksChanged } from '../creation/worldMarksChanged';
import { armAfterSyncedSnapshot } from '../schedule/armObjectSchedules';
import type { CanvasSyncPorts } from '../creation/sync/canvasSyncPorts';
import { canvasProjectionScope, reconcileCanvasBoards } from '../creation/sync/canvasSyncProjection';
import { creationSessionQuota } from '../creation/sessionQuota';
import type { SyncReferenceReader, SyncStores } from './syncPorts';

export function syncReferenceReader(db: Db, env?: Env): SyncReferenceReader {
  return {
    projectInTenant: (tenantId, projectId) => projectInTenant(db, tenantId, projectId),
    taskProjectInTenant: (tenantId, taskId) => taskProjectIfInTenant(db, taskId, tenantId),
    async ticketMemoryAccessible(auth, ticketId) {
      const [ticket] = await db.select({ taskType: tasks.taskType, segmentId: tasks.segmentId }).from(tasks)
        .where(scopedToTenant(tasks, auth.tenantId, eq(tasks.id, ticketId))).limit(1);
      if (!ticket || (ticket.segmentId != null && ticket.segmentId !== auth.segmentId)) return false;
      if (ticket.taskType !== TaskType.SECURITY) return true;
      const security = new SecurityTicketAccessService(db, env);
      const viewer = await ticketViewerFor(env, db, auth.userId, auth.role);
      return SecurityTicketAccessService.canView(viewer, await security.getConfig(auth.tenantId));
    },
    tenantMember: (tenantId, userId) => isActiveTenantMember(db, tenantId, userId),
    chatOwnedBy: (tenantId, userId, chatId) => chatOwnedBy(db, tenantId, userId, chatId),
  };
}

export function syncStoresFor(db: Db, env: Env): SyncStores {
  const usage = syncUsageLedger(db, env);
  const steps = syncStepStore(db);
  const runOutcomes = syncRunOutcomeStore(db, env);
  // PRD 41 §C14: the run-delta evidence blob goes to R2; the read caches are bumped after commit.
  const runDelta = { evidence: runDeltaEvidenceStore(env), invalidate: (tenantId: number) => bumpRunDeltaReads(env, tenantId) };
  // Studio local-first: the plan check reads `env`; the snapshot of a board an edit moved is
  // written on THIS request's handle after the chunk commits, once per board per chunk.
  const canvas: CanvasSyncPorts = {
    sessionQuota: (handle, tenantId, userId) => creationSessionQuota(handle, env, { tenantId, userId }),
    // A synced object that carries its own schedule arms the session alarm (WC-G023): the snapshot is the sync path's one post-commit point.
    scheduleSnapshot: boardSnapshotScheduler(db, (sessionId, objects, saver) => armAfterSyncedSnapshot(db, env, {
      sessionId, tenantId: saver?.tenantId ?? 0, saverUserId: saver?.userId ?? null, coalescedSaverIds: saver?.alsoUserIds, objects, previous: () => previousBoardObjects(db, sessionId),
    }), (board) => pruneBoardHistory(db, env, board), (tenantId, before, now) => worldMarksChanged(env, tenantId, before, now)),
  };
  return {
    ...createSyncRepository(
      db,
      (tx) => namedSyncImporters(tx, usage, steps, runOutcomes, runDelta, canvas, env),
      syncReferenceReader(db, env),
      // A push batch is ONE transaction: a chat an earlier event created is only visible on it.
      (tx) => syncReferenceReader(tx as unknown as Db, env),
    ),
    // A board-scoped pull projects its boards first (bounded by the pull's board cap).
    projectCanvasBoards: (tenantId, boardIds) => reconcileCanvasBoards(db, canvasProjectionScope(tenantId), boardIds),
  };
}
