/**
 * Drizzle-backed implementation of BoardSyncStore + credential decryption.
 *
 * Lives in the application layer (no Hono/route coupling) so the SyncEngine can
 * be wired in both the route handler and any future operation runner. All
 * queries are scoped by tenantId where the table carries it.
 */

import { and, eq, lte } from 'drizzle-orm';
import {
  boardConnections,
  externalTicketLinks,
  boardSyncOutbox,
  boardTypeMappings,
  integrationSyncLogs,
  integrationCredentials,
  tasks,
} from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { recordTaskCreated } from '../activity/taskCreated';
import { onTaskLandedInLane } from '../swimlane/laneEntryTrigger';
import type {
  BoardSyncStore,
  StoredConnection,
  StoredLink,
  UpsertLinkInput,
  UpsertTaskInput,
  OutboxRow,
  TypeMapping,
} from './SyncEngine';
import type { SyncState } from './reconciler';
import type { ChangeSet } from './providers';
import { parseJsonObject } from '../../domain/shared/json';
import { composeDispatcherLabel } from '../runtime/dispatcherLabel';

/**
 * Coerce a stored `fields` jsonb value back into a plain object. The driver may
 * hand back an already-parsed object (neon-http) or a JSON string; both resolve
 * to the same bag. Non-object/empty values become null.
 */
function normalizeFields(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
}

/**
 * @param env When supplied, a ticket synced IN from the tracker fires the canonical
 *   lane auto-run trigger via the shared funnel ({@link onTaskLandedInLane}) — the
 *   same one a board drag uses. Without it (unit tests) the insert is silent, which
 *   is exactly what the inbound path used to do in production: a Jira/Linear ticket
 *   landing in a staffed auto-gated lane never fired the live trigger and was only
 *   rescued up to 5 minutes later by the cron sweep.
 */
export function createDrizzleStore(db: Db, env?: Env): BoardSyncStore {
  return {
    async getConnection(connectionId: string): Promise<StoredConnection | null> {
      const [row] = await db
        .select({
          id: boardConnections.id,
          tenantId: boardConnections.tenantId,
          segmentId: boardConnections.segmentId,
          projectId: boardConnections.projectId,
          provider: boardConnections.provider,
          pollCursor: boardConnections.pollCursor,
        })
        .from(boardConnections)
        .where(eq(boardConnections.id, connectionId))
        .limit(1);
      return row ?? null;
    },

    async getLink(connectionId: string, externalId: string): Promise<StoredLink | null> {
      // tenant-scope: parent-verified — keyed by a connection the engine resolved via getConnection; every entry point (tenant-scoped route lookup, HMAC-verified webhook, system sweep) owns that connection
      const [row] = await db
        .select()
        .from(externalTicketLinks)
        .where(
          and(
            eq(externalTicketLinks.connectionId, connectionId),
            eq(externalTicketLinks.externalId, externalId),
          ),
        )
        .limit(1);
      if (!row) return null;
      return {
        id: row.id,
        connectionId: row.connectionId,
        taskId: row.taskId,
        externalId: row.externalId,
        externalVersion: row.externalVersion,
        contentHash: row.contentHash,
        syncState: row.syncState as SyncState,
        fields: normalizeFields(row.fields),
      };
    },

    async listTypeMappings(connectionId: string): Promise<TypeMapping[]> {
      // tenant-scope: parent-verified — keyed by a connection the engine resolved via getConnection; every entry point (tenant-scoped route lookup, HMAC-verified webhook, system sweep) owns that connection
      const rows = await db
        .select({
          externalType: boardTypeMappings.externalType,
          targetTaskType: boardTypeMappings.targetTaskType,
          targetStatus: boardTypeMappings.targetStatus,
        })
        .from(boardTypeMappings)
        .where(eq(boardTypeMappings.connectionId, connectionId));
      return rows.map((r) => ({ externalType: r.externalType, targetTaskType: r.targetTaskType, targetStatus: r.targetStatus ?? null }));
    },

    async upsertLink(input: UpsertLinkInput): Promise<StoredLink> {
      const now = new Date();
      const [row] = await db
        .insert(externalTicketLinks)
        .values({
          tenantId: input.tenantId,
          segmentId: input.segmentId,
          connectionId: input.connectionId,
          taskId: input.taskId,
          provider: input.provider,
          externalId: input.externalId,
          externalUrl: input.externalUrl,
          externalVersion: input.externalVersion,
          contentHash: input.contentHash,
          fields: input.fields,
          syncState: input.syncState,
          lastInboundAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [externalTicketLinks.connectionId, externalTicketLinks.externalId],
          set: {
            taskId: input.taskId,
            externalUrl: input.externalUrl,
            externalVersion: input.externalVersion,
            contentHash: input.contentHash,
            fields: input.fields,
            syncState: input.syncState,
            lastInboundAt: now,
            updatedAt: now,
          },
        })
        .returning();
      if (!row) throw new Error('upsertLink returned no row');
      return {
        id: row.id,
        connectionId: row.connectionId,
        taskId: row.taskId,
        externalId: row.externalId,
        externalVersion: row.externalVersion,
        contentHash: row.contentHash,
        syncState: row.syncState as SyncState,
        fields: input.fields,
      };
    },

    async upsertTask(input: UpsertTaskInput): Promise<number> {
      const now = new Date();
      if (input.existingTaskId != null) {
        await db
          .update(tasks)
          .set({
            title: input.title, description: input.description, source: input.provider, updatedAt: now,
            // Only write the estimate when the provider supplied one — never clobber
            // a manual estimate with null (EMP-4).
            ...(input.storyPoints != null ? { storyPoints: input.storyPoints } : {}),
          })
          .where(scopedToTenant(tasks, input.tenantId, eq(tasks.id, input.existingTaskId)));
        return input.existingTaskId;
      }
      const key = `${input.provider.toUpperCase()}-${input.externalId}`.slice(0, 100);
      const [row] = await db
        .insert(tasks)
        .values({
          projectId: input.projectId,
          segmentId: input.segmentId ?? undefined,
          key,
          title: input.title,
          description: input.description,
          // Type/status from the persistent board_type_mapping (migration 0256) when
          // present; otherwise the original backlog/task defaults.
          status: input.status ?? 'backlog',
          priority: 'medium',
          taskType: (input.taskType === 'epic' ? 'epic' : 'task'),
          source: input.provider,
          storyPoints: input.storyPoints ?? undefined,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: tasks.id });
      if (!row) throw new Error('upsertTask returned no row');
      // CREATION ATTRIBUTION. Board-sync is the ONE ticket writer that cannot use
      // `TaskService` (it inserts directly, keyed on the provider's external id), so it
      // is the one path that has to call the shared emitter itself — see
      // `activity/taskCreated.ts`. Only on the INSERT branch: an update is a sync, not
      // a creation, and recording one would date every re-synced ticket to its last poll.
      await recordTaskCreated(env, db, {
        tenantId:  input.tenantId,
        segmentId: input.segmentId ?? null,
        taskId:    row.id,
        projectId: input.projectId,
        title:     input.title,
        key,
        via:       'board_sync',
        actor:     { type: 'system', ref: input.provider, name: `${input.provider} board sync` },
        metadata:  { provider: input.provider, externalId: input.externalId },
      });
      // Inbound board-sync is a LANE WRITER like any other: route the new ticket
      // through the ONE funnel so a synced-in ticket that lands in a staffed,
      // auto-gated lane starts its agent immediately instead of waiting for the
      // cron backstop. Best-effort inside the funnel — a dispatch failure never
      // fails the sync.
      if (env) {
        await onTaskLandedInLane(env, db, {
          tenantId:    input.tenantId,
          projectId:   input.projectId,
          taskId:      row.id,
          status:      input.status ?? 'backlog',
          submittedBy: composeDispatcherLabel('system', 'board-sync', input.provider),
        });
      }
      return row.id;
    },

    async setLinkTask(linkId: string, taskId: number): Promise<void> {
      // tenant-scope: parent-verified — linkId is the row getLink/upsertLink just returned for the engine's owned connection
      await db
        .update(externalTicketLinks)
        .set({ taskId, updatedAt: new Date() })
        .where(eq(externalTicketLinks.id, linkId));
    },

    async advanceCursor(connectionId: string, cursor: string | null): Promise<void> {
      // tenant-scope: parent-verified — the connection was resolved by its caller under its tenant (route), its HMAC secret (webhook) or the system sweep
      await db
        .update(boardConnections)
        .set({ pollCursor: cursor, lastPolledAt: new Date(), updatedAt: new Date() })
        .where(eq(boardConnections.id, connectionId));
    },

    async writeSyncLog(input): Promise<void> {
      // board_connections has no credentialId guarantee; sync logs are keyed by
      // credentialId. Resolve the connection's credentialId (best-effort).
      const [conn] = await db
        .select({ credentialId: boardConnections.credentialId, tenantId: boardConnections.tenantId, segmentId: boardConnections.segmentId })
        .from(boardConnections)
        .where(eq(boardConnections.id, input.connectionId))
        .limit(1);
      if (!conn?.credentialId) return; // no credential → skip log (table requires credentialId)
      await db.insert(integrationSyncLogs).values({
        tenantId: input.tenantId,
        segmentId: conn.segmentId,
        credentialId: conn.credentialId,
        status: input.status === 'success' ? 'success' : 'error',
        itemsProcessed: input.itemsProcessed,
        itemsErrored: input.itemsErrored,
        errorMessage: input.errorMessage,
        durationMs: input.durationMs,
        cursorAfter: input.cursorAfter,
        startedAt: new Date(Date.now() - input.durationMs),
        completedAt: new Date(),
      });
    },

    async listPendingOutbox(connectionId: string, now: Date, limit: number): Promise<OutboxRow[]> {
      // Resolve each row's target externalId from its link (connection+task) in one
      // join — drainOutbox needs it to address the provider, and a missing link
      // makes the drain dead-letter the row (rather than guessing).
      // tenant-scope: parent-verified — keyed by a connection the engine resolved via getConnection for its owning caller
      const rows = await db
        .select({
          id: boardSyncOutbox.id,
          connectionId: boardSyncOutbox.connectionId,
          taskId: boardSyncOutbox.taskId,
          changeSet: boardSyncOutbox.changeSet,
          attempts: boardSyncOutbox.attempts,
          externalId: externalTicketLinks.externalId,
        })
        .from(boardSyncOutbox)
        .leftJoin(
          externalTicketLinks,
          and(
            eq(externalTicketLinks.connectionId, boardSyncOutbox.connectionId),
            eq(externalTicketLinks.taskId, boardSyncOutbox.taskId),
          ),
        )
        .where(
          and(
            eq(boardSyncOutbox.connectionId, connectionId),
            eq(boardSyncOutbox.status, 'pending'),
            lte(boardSyncOutbox.nextAttemptAt, now),
          ),
        )
        .limit(limit);
      return rows.map((r) => ({
        id: r.id,
        connectionId: r.connectionId,
        externalId: r.externalId ?? null,
        taskId: r.taskId,
        changeSet: (r.changeSet ? safeParse(r.changeSet) : {}) as ChangeSet,
        attempts: r.attempts,
      }));
    },

    async markOutboxDone(id: string): Promise<void> {
      // tenant-scope: parent-verified — id is a row listPendingOutbox returned for the engine's owned connection
      await db.update(boardSyncOutbox).set({ status: 'done' }).where(eq(boardSyncOutbox.id, id));
    },

    async markOutboxRetry(id: string, attempts: number, nextAttemptAt: Date, lastError: string): Promise<void> {
      // tenant-scope: parent-verified — id is a row listPendingOutbox returned for the engine's owned connection
      await db
        .update(boardSyncOutbox)
        .set({ status: 'pending', attempts, nextAttemptAt, lastError })
        .where(eq(boardSyncOutbox.id, id));
    },

    async markOutboxDead(id: string, lastError: string): Promise<void> {
      // tenant-scope: parent-verified — id is a row listPendingOutbox returned for the engine's owned connection
      await db.update(boardSyncOutbox).set({ status: 'dead', lastError }).where(eq(boardSyncOutbox.id, id));
    },
  };
}

function safeParse(raw: string): Record<string, unknown> {
  return parseJsonObject(raw);
}

// ---------------------------------------------------------------------------
// Credential decryption — delegates to the canonical per-tenant AES-256-GCM
// helper so boardsync/repo consumers honor the SAME versioned key scheme the
// integrations CRUD writes (v2 per-tenant, with legacy v1 global-key fallback).
// Re-exported here for the existing import paths; pass the owning tenantId so a
// v2 row decrypts (a legacy v1 row decrypts with or without it).
// ---------------------------------------------------------------------------

export { decryptCredentials } from '../integrations/credentialCrypto';
import { decryptCredentials } from '../integrations/credentialCrypto';

/** Load + decrypt a board connection's provider credentials. Tenant-scoped. */
export async function loadConnectionCredentials(
  db: Db,
  tenantId: number,
  credentialId: string | null,
  secret: string,
): Promise<{ credentials: Record<string, unknown>; baseUrl: string | null } | null> {
  if (!credentialId) return { credentials: {}, baseUrl: null };
  const [row] = await db
    .select()
    .from(integrationCredentials)
    .where(and(
      eq(integrationCredentials.id, credentialId),
      eq(integrationCredentials.tenantId, tenantId),
      eq(integrationCredentials.isEnabled, true),
    ))
    .limit(1);
  if (!row) return null;
  const creds = await decryptCredentials(row.credentialsEnc, row.iv, secret, tenantId);
  if (!creds) return null;
  return { credentials: creds, baseUrl: row.baseUrl };
}
