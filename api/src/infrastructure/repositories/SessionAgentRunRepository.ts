/**
 * Session-agent runs in the kernel's `runs` table. Queries only: what the rows mean is
 * `application/canvas/agents/runs/sessionAgentRunModel.ts`.
 */
import { and, asc, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { inTransaction, type Db } from '../database/connection';
import { creationSessionObjects, runs } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { isUniqueViolation } from '../database/uniqueViolation';
import { CHECK_KIND, CONTROL_KIND, RUN_KIND, STEP_KIND, type RunRow, type SessionRunRow } from '../../application/canvas/agents/runs/sessionAgentRunModel';
import type { SessionAgentRunStore } from '../../application/canvas/agents/runs/sessionAgentRunPorts';

const ACTIVE_RUN_INDEX = 'uq_runs_session_agent_active';
/** Runs whose rows are read together: the newest few of a session, each bounded by `RUN_STEPS_MAX`. */
const CHILDREN_MAX = 20_000;

const toRow = (row: typeof runs.$inferSelect): RunRow => ({
  id: row.id, kind: row.kind, parentRunId: row.parentRunId, status: row.status, startedAt: row.startedAt, finishedAt: row.finishedAt,
  updatedAt: row.updatedAt, error: row.error, input: row.input, output: row.output,
});
const toRun = (row: typeof runs.$inferSelect | undefined): SessionRunRow | null => (row ? toRow(row) as SessionRunRow : null);

export function createSessionAgentRunStore(db: Db): SessionAgentRunStore {
  const ofRun = (tenantId: number, runId: number) => scopedToTenant(runs, tenantId, eq(runs.id, runId), eq(runs.kind, RUN_KIND));
  const childOf = (tenantId: number, runId: number, kind: string) => scopedToTenant(runs, tenantId, eq(runs.parentRunId, runId), eq(runs.kind, kind));

  return {
    async start(tenantId, objectId, input, checks, now) {
      try {
        // One transaction: a run is never seen, or left behind, without the criteria it will be judged by.
        return await inTransaction(db, async (tx) => {
          const [run] = await tx.insert(runs).values({ tenantId, objectId, kind: RUN_KIND, status: 'running', startedAt: now, updatedAt: now, input }).returning();
          if (!run) throw new Error('the run was not stored');
          if (checks.length > 0) {
            await tx.insert(runs).values(checks.map((check) => ({ tenantId, objectId, kind: CHECK_KIND, parentRunId: run.id, status: 'queued', updatedAt: now, input: check })));
          }
          return toRun(run);
        });
      } catch (error) {
        if (isUniqueViolation(error, ACTIVE_RUN_INDEX)) return null;
        throw error;
      }
    },

    async failSilent(tenantId, objectId, agentRef, before, error, now) {
      await db.update(runs).set({ status: 'failed', error, finishedAt: now, updatedAt: now }).where(scopedToTenant(runs, tenantId,
        eq(runs.kind, RUN_KIND), eq(runs.objectId, objectId), eq(runs.status, 'running'), lt(runs.updatedAt, before),
        sql`${runs.input}->>'agentRef' = ${agentRef}`));
    },

    async find(tenantId, runId) {
      const [row] = await db.select().from(runs).where(ofRun(tenantId, runId)).limit(1);
      return toRun(row);
    },

    async list(tenantId, objectId, limit) {
      const rows = await db.select().from(runs)
        .where(scopedToTenant(runs, tenantId, eq(runs.objectId, objectId), eq(runs.kind, RUN_KIND)))
        .orderBy(desc(runs.id)).limit(limit);
      return rows.map((row) => toRow(row) as SessionRunRow);
    },

    async children(tenantId, runIds) {
      if (runIds.length === 0) return [];
      const rows = await db.select().from(runs)
        .where(scopedToTenant(runs, tenantId, inArray(runs.parentRunId, [...runIds])))
        .orderBy(asc(runs.id)).limit(CHILDREN_MAX);
      return rows.map(toRow);
    },

    async move(tenantId, runId, from, to, patch, now) {
      const [row] = await db.update(runs)
        .set({ status: to, updatedAt: now, ...(to === 'running' ? {} : { finishedAt: now }), ...patch })
        .where(and(ofRun(tenantId, runId), inArray(runs.status, [...from])))
        .returning();
      return toRun(row);
    },

    async touch(tenantId, runId, now) {
      await db.update(runs).set({ updatedAt: now }).where(and(ofRun(tenantId, runId), eq(runs.status, 'running')));
    },

    async saveOutput(tenantId, runId, output, now) {
      await db.update(runs).set({ output, updatedAt: now }).where(ofRun(tenantId, runId));
    },

    async countSteps(tenantId, runId) {
      const [row] = await db.select({ steps: count() }).from(runs).where(childOf(tenantId, runId, STEP_KIND));
      return Number(row?.steps ?? 0);
    },

    async addSteps(tenantId, runId, steps, now) {
      if (steps.length === 0) return;
      await db.insert(runs).values(steps.map(({ input, ok }) => ({
        tenantId, kind: STEP_KIND, parentRunId: runId, status: ok ? 'succeeded' : 'failed', startedAt: now, finishedAt: now, updatedAt: now, input,
      }))).onConflictDoNothing();
    },

    async saveCheck(tenantId, checkId, status, output, now) {
      await db.update(runs).set({ status, output, finishedAt: now, updatedAt: now })
        .where(scopedToTenant(runs, tenantId, eq(runs.id, checkId), eq(runs.kind, CHECK_KIND)));
    },

    async addControl(tenantId, runId, input, now) {
      const [row] = await db.insert(runs).values({ tenantId, kind: CONTROL_KIND, parentRunId: runId, status: 'queued', updatedAt: now, input }).returning({ id: runs.id });
      if (!row) throw new Error('the message to the agent was not stored');
      return row.id;
    },

    async acknowledgeControls(tenantId, runId, ids, now) {
      if (ids.length === 0) return;
      await db.update(runs).set({ status: 'succeeded', finishedAt: now, updatedAt: now })
        .where(and(childOf(tenantId, runId, CONTROL_KIND), inArray(runs.id, [...ids])));
    },

    async objects(sessionId, ids) {
      if (ids.length === 0) return [];
      return db.select({ id: creationSessionObjects.id, kind: creationSessionObjects.kind, content: creationSessionObjects.content })
        .from(creationSessionObjects)
        .where(and(eq(creationSessionObjects.sessionId, sessionId), inArray(creationSessionObjects.id, [...ids])));
    },
  };
}
