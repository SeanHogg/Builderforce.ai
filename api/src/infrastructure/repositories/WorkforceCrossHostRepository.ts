/**
 * WorkforceCrossHostRepository — Drizzle storage for the cross-host workforce store (AE-G093, migrations 1410 + 1413).
 * Implements {@link CrossHostStore}: each method is ONE statement, so atomicity is the database's, not a read-then-write
 * race. Every statement is scoped by (tenant, application, environment). The ownership test of a read or a cursor advance
 * (`EXISTS … owner_host = $owner`) is INSIDE its statement, so a deposed owner cannot slip a read or an advance in between
 * a check and the work.
 *
 * Commit order. `seq` is a bigserial: it is assigned when a post is INSERTED but visible only when it COMMITS, so a post
 * that took seq 7 can commit after one that took seq 8. A reader that had already seen 8 and advanced its cursor would then
 * skip 7 forever. A read therefore only returns rows older than {@link INBOX_COMMIT_LAG}: by then any in-flight insert
 * (a single autocommit statement) has committed, so what is returned is a gap-free prefix. LIMIT (known): the guard assumes an
 * insert commits within the lag; a post stalled longer than that (a paused connection) could still be skipped. The cost is
 * that a post becomes readable a few seconds after it is made, which the owner's poll does not notice.
 */
import { and, eq, sql } from 'drizzle-orm';
import type {
  CheckpointRecord, CheckpointSave, CrossHostStore, InboxBatch, InboxMessage, InboxPost, WorkforceKey,
} from '../../application/workforce/crossHostState';
import type { Db } from '../database/connection';
import { workforceCheckpoints, workforceInbox } from '../database/schema/agents';

/** How old an inbox row must be before it is read (see the header). */
export const INBOX_COMMIT_LAG = '3 seconds';
/** Consumed inbox rows are kept this long before the cursor advance prunes them. */
export const INBOX_RETENTION = '7 days';
/** A cursor not touched for this long no longer holds pruning back (its agent is gone). */
export const CURSOR_STALE_AFTER = '7 days';

const checkpointScope = (key: WorkforceKey) => and(
  eq(workforceCheckpoints.tenantId, key.tenantId),
  eq(workforceCheckpoints.applicationId, key.applicationId),
  eq(workforceCheckpoints.environment, key.environment),
);

const inboxScope = (key: WorkforceKey) => and(
  eq(workforceInbox.tenantId, key.tenantId),
  eq(workforceInbox.applicationId, key.applicationId),
  eq(workforceInbox.environment, key.environment),
);

const checkpointValues = (save: CheckpointSave) => ({
  snapshotVersion: save.snapshotVersion,
  snapshot: save.snapshot,
  policyFingerprint: save.policyFingerprint ?? '',
  ownerHost: save.ownerHost,
  lastSaveId: save.saveId,
});

/** `EXISTS` of the checkpoint row held by `ownerHost` in this scope (raw SQL: the table names are the schema's own). */
const ownsCheckpoint = (key: WorkforceKey, ownerHost: string) => sql`EXISTS (
  SELECT 1 FROM workforce_checkpoints
  WHERE tenant_id = ${key.tenantId}::integer AND application_id = ${key.applicationId} AND environment = ${key.environment} AND owner_host = ${ownerHost})`;

/**
 * One statement for every listener: the owner test, each agent's cursor (0 when none), and per agent the next `limit` rows
 * past it that are old enough. Rows of any origin are scanned (`scannedThrough` is the last one), so an agent that no message
 * wakes still moves its cursor.
 */
function listInboxSql(key: WorkforceKey, agentIds: string[], limit: number, ownerHost: string) {
  const agents = sql.join(agentIds.map((id) => sql`${id}`), sql`, `);
  return sql`
    WITH o AS (SELECT ${ownsCheckpoint(key, ownerHost)} AS owned),
    a AS (SELECT u.agent_id::text AS agent_id FROM unnest(ARRAY[${agents}]::text[]) AS u(agent_id)),
    c AS (
      SELECT a.agent_id, COALESCE(k.seq, 0) AS seq FROM a
      LEFT JOIN workforce_inbox_cursors k
        ON k.tenant_id = ${key.tenantId}::integer AND k.application_id = ${key.applicationId} AND k.environment = ${key.environment} AND k.agent_id = a.agent_id)
    SELECT o.owned, c.agent_id, m.seq, m.delivery_id, m.from_agent, m.event, m.summary, m.payload, m.from_run_id, m.origin_host, m.created_at
    FROM o
    LEFT JOIN c ON o.owned
    LEFT JOIN LATERAL (
      SELECT * FROM workforce_inbox i
      WHERE i.tenant_id = ${key.tenantId}::integer AND i.application_id = ${key.applicationId} AND i.environment = ${key.environment}
        AND i.seq > c.seq AND i.created_at < now() - interval '${sql.raw(INBOX_COMMIT_LAG)}'
      ORDER BY i.seq LIMIT ${limit}::integer) m ON true
    ORDER BY c.agent_id, m.seq`;
}

interface ListRow {
  owned: boolean;
  agent_id: string | null;
  seq: number | string | null;
  delivery_id: string; from_agent: string; event: string; summary: string; payload: unknown;
  from_run_id: string | null; origin_host: string; created_at: string | Date;
}

function batchesOf(rows: ListRow[], agentIds: string[], limit: number): InboxBatch[] {
  const byAgent = new Map<string, InboxMessage[]>(agentIds.map((id) => [id, []]));
  for (const row of rows) {
    if (row.agent_id === null || row.seq === null) continue;
    byAgent.get(row.agent_id)?.push({
      seq: Number(row.seq), deliveryId: row.delivery_id, fromAgent: row.from_agent, event: row.event, summary: row.summary,
      payload: row.payload ?? null, fromRunId: row.from_run_id, originHost: row.origin_host, createdAt: new Date(row.created_at).toISOString(),
    });
  }
  return [...byAgent].map(([agentId, messages]) => ({ agentId, messages, scannedThrough: messages.length ? messages[messages.length - 1]!.seq : null, full: messages.length >= limit }));
}

/**
 * Move one agent's cursor and prune, in ONE statement, ONLY while `ownerHost` owns the checkpoint (else no row: `null`). The
 * cursor is `GREATEST(existing, LEAST(seq, newest message))`: it never moves back and never runs past the log (a cursor ahead
 * of every future seq would swallow new posts). Rows are pruned when they are older than the retention window AND at or below
 * the lowest cursor of every other agent still alive (touched within {@link CURSOR_STALE_AFTER}) and the moved one; an agent
 * with no cursor yet holds nothing back, so a message it never read is dropped after the window. A refused advance prunes
 * nothing (the `EXISTS (SELECT 1 FROM moved)` guard: `LEAST` ignores NULLs).
 */
function advanceCursorSql(key: WorkforceKey, agentId: string, seq: number, ownerHost: string) {
  const newest = sql`(SELECT COALESCE(max(seq), 0) FROM workforce_inbox WHERE tenant_id = ${key.tenantId}::integer AND application_id = ${key.applicationId} AND environment = ${key.environment})`;
  return sql`
    WITH moved AS (
      INSERT INTO workforce_inbox_cursors (tenant_id, application_id, environment, agent_id, seq)
      SELECT ${key.tenantId}::integer, ${key.applicationId}::text, ${key.environment}::text, ${agentId}::text, LEAST(${seq}::bigint, ${newest})
      WHERE ${ownsCheckpoint(key, ownerHost)}
      ON CONFLICT (tenant_id, application_id, environment, agent_id)
      DO UPDATE SET seq = GREATEST(workforce_inbox_cursors.seq, LEAST(EXCLUDED.seq, ${newest})), updated_at = now()
      RETURNING seq
    ), pruned AS (
      DELETE FROM workforce_inbox
      WHERE EXISTS (SELECT 1 FROM moved)
        AND tenant_id = ${key.tenantId}::integer AND application_id = ${key.applicationId} AND environment = ${key.environment}
        AND created_at < now() - interval '${sql.raw(INBOX_RETENTION)}'
        AND seq <= LEAST(
          (SELECT seq FROM moved),
          COALESCE((SELECT min(seq) FROM workforce_inbox_cursors
                    WHERE tenant_id = ${key.tenantId}::integer AND application_id = ${key.applicationId} AND environment = ${key.environment}
                      AND agent_id <> ${agentId} AND updated_at > now() - interval '${sql.raw(CURSOR_STALE_AFTER)}'), (SELECT seq FROM moved)))
    )
    SELECT seq FROM moved`;
}

export function workforceCrossHostRepository(db: Db): CrossHostStore {
  return {
    async getCheckpoint(key) {
      const [row] = await db.select({
        generation: workforceCheckpoints.generation,
        snapshotVersion: workforceCheckpoints.snapshotVersion,
        snapshot: workforceCheckpoints.snapshot,
        savedAt: workforceCheckpoints.savedAt,
      }).from(workforceCheckpoints).where(checkpointScope(key)).limit(1);
      return row ? ({ ...row, savedAt: row.savedAt.toISOString() } satisfies CheckpointRecord) : null;
    },

    async getCheckpointHead(key) {
      const [row] = await db.select({ generation: workforceCheckpoints.generation, ownerHost: workforceCheckpoints.ownerHost, lastSaveId: workforceCheckpoints.lastSaveId })
        .from(workforceCheckpoints).where(checkpointScope(key)).limit(1);
      return row ?? null;
    },

    async insertCheckpoint(key, save) {
      const [row] = await db.insert(workforceCheckpoints)
        .values({ tenantId: key.tenantId, applicationId: key.applicationId, environment: key.environment, generation: 1, ...checkpointValues(save) })
        .onConflictDoNothing()
        .returning({ generation: workforceCheckpoints.generation });
      return row?.generation ?? null;
    },

    async updateCheckpoint(key, expected, save) {
      const [row] = await db.update(workforceCheckpoints)
        .set({ ...checkpointValues(save), generation: sql`${workforceCheckpoints.generation} + 1`, savedAt: sql`now()` })
        .where(and(checkpointScope(key), eq(workforceCheckpoints.generation, expected)))
        .returning({ generation: workforceCheckpoints.generation });
      return row?.generation ?? null;
    },

    async insertInbox(key, post: InboxPost) {
      const [row] = await db.insert(workforceInbox)
        .values({
          tenantId: key.tenantId, applicationId: key.applicationId, environment: key.environment,
          deliveryId: post.deliveryId, fromAgent: post.fromAgent, event: post.event, summary: post.summary,
          payload: post.payload ?? null, fromRunId: post.fromRunId ?? null, originHost: post.originHost,
        })
        .onConflictDoNothing({ target: [workforceInbox.tenantId, workforceInbox.applicationId, workforceInbox.environment, workforceInbox.deliveryId] })
        .returning({ seq: workforceInbox.seq });
      return row?.seq ?? null;
    },

    async findInboxSeq(key, deliveryId) {
      const [row] = await db.select({ seq: workforceInbox.seq }).from(workforceInbox)
        .where(and(inboxScope(key), eq(workforceInbox.deliveryId, deliveryId))).limit(1);
      return row?.seq ?? null;
    },

    async listInbox(key, read) {
      const agentIds = [...new Set(read.agentIds)];
      const { rows } = await db.execute(listInboxSql(key, agentIds, read.limit, read.ownerHost));
      const listed = rows as unknown as ListRow[];
      return listed[0]?.owned ? batchesOf(listed, agentIds, read.limit) : null;
    },

    async advanceCursor(key, agentId, seq, ownerHost) {
      const { rows } = await db.execute(advanceCursorSql(key, agentId, seq, ownerHost));
      const moved = rows[0] as { seq: number | string } | undefined;
      return moved ? Number(moved.seq) : null;
    },
  };
}
