import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { eachRow } from '../operations/eachRow';
import { BATCH_SIZES } from '../operations/batchSizes';
/**
 * Board-sync sweep — the cron-driven half of external board synchronization.
 *
 * For every active `board_connections` row whose `poll_interval_sec` has elapsed
 * since its `last_polled_at`, this:
 *   1. inbound-polls the provider (`SyncEngine.syncConnection`) — which advances
 *      `pollCursor`/`lastPolledAt` and writes a sync log, and
 *   2. drains the transactional outbox (`SyncEngine.drainOutbox`) so locally
 *      originated changes are pushed back to the provider with retry/backoff.
 *
 * Invoked from the Worker `scheduled()` handler on the frequent tick (mirrors
 * `runDueTriggers`). Each connection is processed independently so one bad
 * credential / unreachable provider can't stall the rest of the sweep. Cheap on
 * an idle tick: a single indexed "active connections" query, then an in-memory
 * due-filter (connection counts are small, per-tenant).
 */

import { and, eq, sql } from 'drizzle-orm';
import { buildDatabase } from '../../infrastructure/database/connection';
import { workerEnv } from '../shared/workerEnv';
import { boardConnections } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { SyncEngine, type StoredConnection } from './SyncEngine';
import { createDrizzleStore, loadConnectionCredentials } from './drizzleStore';
import { createBoardProvider, isPermanentBoardProviderError } from './providers';
import { isItsmProvider, syncItsmConnection } from './itsmIngest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

export interface BoardSyncSweepEnv {
  NEON_DATABASE_URL: string;
  INTEGRATION_ENCRYPTION_SECRET?: string;
  JWT_SECRET: string;
  /** Optional — present when invoked from the Worker scheduled() handler. Lets the
   *  ITSM path bump the Quality lens cache. Degrades gracefully when absent. */
  AUTH_CACHE_KV?: KVNamespace;
}

export interface BoardSyncSweepResult {
  due: number;
  synced: number;
  drained: number;
  errors: number;
  /** Set (1) when more active connections exist beyond this pass's bound; the stalest-polled go first, so they are reached next pass. */
  notReached?: number;
}

/** Most active connections one pass reads; never-polled first, then the stalest `last_polled_at`. */
const { MAX_CONNECTIONS_PER_PASS } = BATCH_SIZES;

/** A connection is due when it has never polled or its interval has elapsed. Pure; exported for tests. */
export function isDue(
  conn: { lastPolledAt: Date | null; pollIntervalSec: number },
  now: Date,
): boolean {
  if (!conn.lastPolledAt) return true;
  const elapsedMs = now.getTime() - conn.lastPolledAt.getTime();
  return elapsedMs >= conn.pollIntervalSec * 1000;
}

/** Build a SyncEngine for one connection, resolving + decrypting its credentials. */
async function engineForConnection(
  db: Db,
  secret: string,
  conn: typeof boardConnections.$inferSelect,
  env: Env,
): Promise<SyncEngine | null> {
  const loaded = await loadConnectionCredentials(db, conn.tenantId, conn.credentialId, secret);
  if (!loaded) return null; // bad/missing credential — skip, surfaced via sync log on next manual run
  // `env` is what lets a ticket synced IN fire the lane auto-run trigger (the funnel
  // in drizzleStore.upsertTask); without it the inbound path lands tickets silently.
  const store = createDrizzleStore(db, env);
  return new SyncEngine(store, (sc: StoredConnection) =>
    createBoardProvider(
      sc.provider,
      { credentials: loaded.credentials, baseUrl: loaded.baseUrl, externalBoardId: conn.externalBoardId },
      fetch,
    ),
  );
}

export interface BoardSyncSweepOptions {
  /** "Sync now": only this tenant's active connections, each one due regardless of its interval. */
  tenantId?: number;
}

/**
 * Poll + drain every active board connection whose interval has elapsed, or, scoped to one
 * tenant ("Sync now"), every active connection of that tenant.
 */
export async function runBoardSyncSweep(env: BoardSyncSweepEnv, opts: BoardSyncSweepOptions = {}): Promise<BoardSyncSweepResult> {
  const db = buildDatabase(workerEnv(env));
  const secret = integrationCredentialSecret(env);
  const now = new Date();

  const fetched = await db
    .select()
    .from(boardConnections)
    .where(opts.tenantId === undefined
      ? eq(boardConnections.status, 'active')
      : and(eq(boardConnections.status, 'active'), eq(boardConnections.tenantId, opts.tenantId)))
    .orderBy(sql`${boardConnections.lastPolledAt} asc nulls first`)
    .limit(MAX_CONNECTIONS_PER_PASS + 1);
  const active = fetched.slice(0, MAX_CONNECTIONS_PER_PASS);

  const due = opts.tenantId === undefined ? active.filter((conn) => isDue(conn, now)) : active;

  let synced = 0;
  let drained = 0;
  let errors = 0;

  await eachRow(
    due,
    {
      source: 'application/boardsync/runBoardSyncSweep.ts',
      operation: 'runBoardSyncSweep',
      describe: (conn) => ({ logMessage: `connection ${conn.id} failed`, tenantId: conn.tenantId, connectionId: conn.id, provider: conn.provider, connectionStatus: conn.status }),
      onError: async (conn, e) => {
        errors++;
        if (!isPermanentBoardProviderError(e)) return;
        await db
          .update(boardConnections)
          .set({ status: 'degraded', updatedAt: new Date() })
          .where(and(
            eq(boardConnections.id, conn.id),
            eq(boardConnections.tenantId, conn.tenantId),
          ));
      },
    },
    async (conn) => {
      // ITSM connections (Freshservice/ServiceNow) feed support_tickets (the
      // Quality lens), NOT the task board — divert them before the task engine.
      if (isItsmProvider(conn.provider)) {
        const loaded = await loadConnectionCredentials(db, conn.tenantId, conn.credentialId, secret);
        if (!loaded) { errors++; return; }
        const provider = createBoardProvider(
          conn.provider,
          { credentials: loaded.credentials, baseUrl: loaded.baseUrl, externalBoardId: conn.externalBoardId },
          fetch,
        );
        await syncItsmConnection(db, env as unknown as Env, conn, provider, createDrizzleStore(db, env as unknown as Env));
        synced++;
        return; // read-only into support_tickets; no outbox drain
      }

      const engine = await engineForConnection(db, secret, conn, env as unknown as Env);
      if (!engine) {
        errors++;
        return;
      }
      // Inbound poll first (advances cursor + lastPolledAt), then reverse drain.
      await engine.syncConnection(conn.id);
      synced++;
      const drainResult = await engine.drainOutbox(conn.id);
      drained += drainResult.succeeded;
    },
  );

  return { due: due.length, synced, drained, errors, ...(fetched.length > active.length ? { notReached: 1 } : {}) };
}
