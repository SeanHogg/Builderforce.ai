/**
 * Plan-based retention for TENANT HISTORY (zero-cost-platform §3.3, closes HOST-G024).
 *
 * `SWEPT_TABLES` windows are PLATFORM policy (one window per log table, cross-tenant). Tenant
 * history is different: how long a workspace keeps its chat and canvas history is a PLAN
 * allowance (`historyRetentionDays`: 90 / 365 / 730), so the window is read per tenant here and
 * three relations are purged against it:
 *
 *   brain_chat_messages     joined to brain_chats.tenant_id          (core)
 *   creation_session_events joined to creation_sessions.tenant_id    (core)
 *   replay_recordings       its own tenant_id                        (operational)
 *
 * NOT `brain_chat_steps`: steps are run telemetry, already purged at 30 days by SWEPT_TABLES.
 * (Replay recordings are ALSO bounded by their per-site window, at most 90 days, in
 * `replayRetention`; the plan window is the ceiling above it and is the one place a longer site
 * window could never outlive a plan.)
 *
 * BATCHED BY PLAN, BOUNDED PER STATEMENT. Tenants are grouped by their window; each group is cut
 * into chunks of {@link PLAN_HISTORY_TENANT_CHUNK} ids, and every (relation, chunk) is ONE
 * `boundedDelete` (at most `PURGE_BATCH_ROWS` rows), sent with the rest of its endpoint in a single
 * `runPurgeBatch` round trip. A backlog drains over successive runs, as every swept table does.
 */
import { and, asc, gt, inArray, lt } from 'drizzle-orm';
import { buildDatabase, databaseForConnection, type Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import {
  brainChatMessages,
  brainChats,
  creationSessionEvents,
  creationSessions,
  replayRecordings,
  tenants,
} from '../../infrastructure/database/schema';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { DAY_MS } from '../../domain/shared/time';
import { resolveHistoryRetentionDays } from '../../domain/tenant/PlanLimits';
import { limitsInputOf } from '../tenant/tenantPlanSnapshot';
import { BATCH_SIZES } from '../operations/batchSizes';
import { readAllKeysetPages } from '../operations/keysetPages';
import { boundedDelete, runPurgeBatch, type PurgeStatement } from './boundedPurge';

/** Tenant ids per delete statement: keeps the `IN (...)` list a sane size. */
export const PLAN_HISTORY_TENANT_CHUNK = 500;

export interface NamedPurgeStatement {
  name: string;
  statement: PurgeStatement;
}

/**
 * A window this purge may cut against: a positive, finite number of days. `-1` (the limit tables'
 * "unlimited"), `0`, a negative or a missing value means "keep everything" — never a cutoff of now,
 * which would purge the tenant's whole history.
 */
export function isPurgeableHistoryWindow(days: number | null | undefined): days is number {
  return typeof days === 'number' && Number.isFinite(days) && days > 0;
}

/** Tenant ids grouped by the number of days their plan keeps history; unlimited plans are left out. */
export async function tenantsByHistoryWindow(
  db: Db,
  now: Date = new Date(),
  pageSize: number = BATCH_SIZES.SWEEP_PAGE_ROWS,
): Promise<Map<number, number[]>> {
  // Every tenant must be covered (one missed here keeps its history forever), so the read is
  // keyset-paged by id: bounded statements, identical coverage.
  const rows = await readAllKeysetPages(
    (after: number | undefined, limit: number) => db
      .select({ id: tenants.id, plan: tenants.plan, billingStatus: tenants.billingStatus, trialEndsAt: tenants.trialEndsAt, limitsEffectiveFrom: tenants.limitsEffectiveFrom, planChangeNotifiedAt: tenants.planChangeNotifiedAt, createdAt: tenants.createdAt })
      .from(tenants)
      .where(after === undefined ? undefined : gt(tenants.id, after))
      .orderBy(asc(tenants.id))
      .limit(limit),
    (row) => row.id,
    pageSize,
  );
  const byDays = new Map<number, number[]>();
  for (const row of rows) {
    const days: number | null | undefined = resolveHistoryRetentionDays(limitsInputOf(row, now));
    if (!isPurgeableHistoryWindow(days)) continue;
    const ids = byDays.get(days) ?? [];
    ids.push(row.id);
    byDays.set(days, ids);
  }
  return byDays;
}

/**
 * The bounded deletes for one window group, split by endpoint. PURE (builds statements, runs
 * nothing), so the per-plan windows are testable without a database.
 */
export function planHistoryStatements(
  coreDb: Db,
  operationalDb: Db,
  byDays: ReadonlyMap<number, readonly number[]>,
  now: Date,
): { primary: NamedPurgeStatement[]; transactional: NamedPurgeStatement[] } {
  const primary: NamedPurgeStatement[] = [];
  const transactional: NamedPurgeStatement[] = [];
  for (const [days, ids] of byDays) {
    const cutoff = new Date(now.getTime() - days * DAY_MS);
    for (let i = 0; i < ids.length; i += PLAN_HISTORY_TENANT_CHUNK) {
      const chunk = ids.slice(i, i + PLAN_HISTORY_TENANT_CHUNK);
      const label = `${days}d#${i / PLAN_HISTORY_TENANT_CHUNK}`;
      primary.push(
        {
          name: `brain_chat_messages@plan:${label}`,
          statement: boundedDelete(coreDb, brainChatMessages, and(
            lt(brainChatMessages.createdAt, cutoff),
            inArray(brainChatMessages.chatId, coreDb.select({ id: brainChats.id }).from(brainChats).where(inArray(brainChats.tenantId, chunk))),
          )!),
        },
        {
          name: `creation_session_events@plan:${label}`,
          statement: boundedDelete(coreDb, creationSessionEvents, and(
            lt(creationSessionEvents.createdAt, cutoff),
            inArray(creationSessionEvents.sessionId, coreDb.select({ id: creationSessions.id }).from(creationSessions).where(inArray(creationSessions.tenantId, chunk))),
          )!),
        },
      );
      transactional.push({
        name: `replay_recordings@plan:${label}`,
        statement: boundedDelete(operationalDb, replayRecordings, acrossTenants(
          replayRecordings,
          'scheduled_sweep',
          inArray(replayRecordings.tenantId, chunk),
          lt(replayRecordings.startedAt, cutoff),
        )),
      });
    }
  }
  return { primary, transactional };
}

/** Purge tenant history past each tenant's plan window. `onError` is told which batch failed. */
export async function runPlanHistoryRetention(
  env: Env,
  now: Date,
  onError: (name: string, error: unknown) => void,
  db: Db = buildDatabase(env),
): Promise<{ windows: number; statements: number }> {
  const byDays = await tenantsByHistoryWindow(db, now);
  const coreDb = databaseForConnection(env, 'primary', db);
  const operationalDb = databaseForConnection(env, 'transactional', db);
  const { primary, transactional } = planHistoryStatements(coreDb, operationalDb, byDays, now);
  await runPurgeBatch(coreDb, primary, onError);
  await runPurgeBatch(operationalDb, transactional, onError);
  return { windows: byDays.size, statements: primary.length + transactional.length };
}
