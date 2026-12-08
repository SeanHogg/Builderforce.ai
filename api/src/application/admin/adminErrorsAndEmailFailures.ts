/**
 * Superadmin platform-health reads and the one maintenance write: the cached
 * rollup, the operational error log (answer-first page + one entry), the email
 * delivery failure ledger, and the admin-triggered VACUUM ANALYZE.
 */
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import {
  buildTransactionalDatabase,
  databaseForConnection,
  type Db,
} from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { emailDeliveryFailures } from '../../infrastructure/database/schema';
import { vacuumRelation } from '../maintenance/tableMaintenance';
import {
  getErrorLogEntry,
  listErrorLogSources,
  queryErrorLog,
  summarizeErrorLog,
  type ErrorLogFilters,
} from '../observability/errorLogQuery';
import { computePlatformRollup } from './platformRollup';

/** Platform-wide historical trends, cached on a short TTL (platform-scoped). */
export function cachedPlatformRollup(env: Env, db: Db, days: number) {
  return getOrSetCached(
    env,
    `admin:platform-rollup:d:${days}`,
    () => computePlatformRollup(db, days),
    { kvTtlSeconds: 120, l1TtlMs: 30_000 },
  );
}

/**
 * The error-log page + rollup + sources. Reads the OPERATIONAL database — that is
 * where persistCaughtError writes. Cached on the exact filter set: the log is
 * append-only, so a short TTL is safe and the unfiltered first page stops hitting
 * Neon on every superadmin refresh.
 */
export function adminErrorLogPage(env: Env, filters: ErrorLogFilters) {
  const db = buildTransactionalDatabase(env);
  return getOrSetCached(
    env,
    `admin:errors:${JSON.stringify(filters)}`,
    async () => {
      const [page, summary, sources] = await Promise.all([
        queryErrorLog(db, filters),
        summarizeErrorLog(db, { ...filters, offset: 0 }),
        listErrorLogSources(db, filters.sinceHours),
      ]);
      return { ...page, summary, sources };
    },
    { kvTtlSeconds: 30, l1TtlMs: 10_000 },
  );
}

/** One error-log entry with full stack + context, or null. */
export function adminErrorLogEntry(env: Env, id: number) {
  return getErrorLogEntry(buildTransactionalDatabase(env), id);
}

/**
 * Normal VACUUM ANALYZE (never FULL / arbitrary SQL) on the chosen database.
 * Same statement builder the daily maintenance sweep uses, so the quoting rule
 * and the relation-name guard cannot diverge between the two callers.
 */
export async function vacuumAdminTarget(
  env: Env,
  db: Db,
  target: 'primary' | 'transactional',
  table: string | undefined,
): Promise<void> {
  await vacuumRelation(databaseForConnection(env, target, db), table);
}

export interface EmailFailureQuery {
  deliveryType?: string;
  q?: string;
  limit: number;
  offset: number;
}

/**
 * The durable provider-rejection ledger. Message bodies, OTPs and API keys are
 * never stored, so this view is diagnostic without becoming a secrets store.
 */
export async function listEmailDeliveryFailures(db: Db, query: EmailFailureQuery) {
  const { limit, offset } = query;
  const conditions = [];
  if (query.deliveryType) conditions.push(eq(emailDeliveryFailures.deliveryType, query.deliveryType.slice(0, 64)));
  if (query.q) {
    const needle = `%${query.q.slice(0, 200)}%`;
    conditions.push(or(
      ilike(emailDeliveryFailures.recipient, needle),
      ilike(emailDeliveryFailures.errorMessage, needle),
    )!);
  }
  const where = conditions.length ? and(...conditions) : undefined;
  const [failures, countRows, summaryRows, typeRows] = await Promise.all([
    db.select().from(emailDeliveryFailures).where(where)
      .orderBy(desc(emailDeliveryFailures.createdAt)).limit(limit).offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(emailDeliveryFailures).where(where),
    db.select({
      total: sql<number>`count(*)::int`,
      last24Hours: sql<number>`count(*) filter (where ${emailDeliveryFailures.createdAt} >= now() - interval '24 hours')::int`,
      affectedRecipients: sql<number>`count(distinct ${emailDeliveryFailures.recipient})::int`,
      latestAt: sql<Date | null>`max(${emailDeliveryFailures.createdAt})`,
    }).from(emailDeliveryFailures),
    db.selectDistinct({ deliveryType: emailDeliveryFailures.deliveryType })
      .from(emailDeliveryFailures).orderBy(emailDeliveryFailures.deliveryType),
  ]);
  const total = countRows[0]?.count ?? 0;
  return {
    failures,
    total,
    returned: failures.length,
    offset,
    hasMore: offset + failures.length < total,
    summary: summaryRows[0] ?? { total: 0, last24Hours: 0, affectedRecipients: 0, latestAt: null },
    deliveryTypes: typeRows.map((row) => row.deliveryType),
  };
}
