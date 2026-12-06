/**
 * Measure how many bytes of stored data each tenant holds.
 *
 * The WHAT is `TENANT_STORAGE_REGISTRY` (data) plus `R2_TENANT_PREFIXES`; this module is only the
 * arithmetic. For a page of tenants it sends ONE statement per endpoint, a `UNION ALL` of one
 * grouped `SUM(pg_column_size(t.*))` per registry relation, so a page costs two round trips no
 * matter how many tenants or relations it covers (no N+1). `pg_column_size(t.*)` is the row as
 * stored (TOASTed values included), the same figure `tableMaintenance` samples.
 *
 * BOUNDED. A statement only ever scans the rows of the tenants in its page (`tenant_id IN (...)`,
 * through the parent join for the history tables), and the R2 listing is capped per prefix.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { Env } from '../../env';
import { databaseForConnection, type Db } from '../../infrastructure/database/connection';
import { isSafeRelationName } from '../maintenance/tableMaintenance';
import {
  R2_TENANT_PREFIXES,
  SOFT_DELETE_RULES,
  TENANT_STORAGE_REGISTRY,
  type StorageConnection,
  type TenantStorageEntry,
} from './tenantStorageRegistry';

/** R2 `list` pages read per prefix per tenant: 50 x 1000 objects, enough to see a cap breach. */
export const MAX_R2_PAGES_PER_PREFIX = 50;
/** Tenants whose R2 prefixes are listed at once. */
const R2_CONCURRENCY = 10;

export interface TenantStorageMeasure {
  /** Database bytes + R2 bytes. */
  bytes: number;
  /** Database bytes by registry key, for the operation's report. */
  byKey: Record<string, number>;
  r2Bytes: number;
}

/** A registry identifier, quoted. Only ever called with registry constants, validated first. */
function ident(name: string): SQL {
  if (!isSafeRelationName(name)) throw new Error(`Unsafe storage-registry identifier: ${name}`);
  return sql.raw(`"${name}"`);
}

/** The grouped size query for one registry relation over one page of tenants. */
export function entryMeasureSql(entry: TenantStorageEntry, tenantIds: readonly number[]): SQL {
  const ids = sql.join(tenantIds.map((id) => sql`${id}`), sql`, `);
  const relation = ident(entry.relation);
  if (entry.join.kind === 'direct') {
    const tenant = ident(entry.join.tenantColumn);
    return sql`SELECT ${entry.key}::text AS key, t.${tenant}::int AS tenant_id, COALESCE(SUM(pg_column_size(t.*)), 0)::bigint AS bytes
      FROM ${relation} t WHERE t.${tenant} IN (${ids})${liveRows(entry.relation, 't')} GROUP BY t.${tenant}`;
  }
  const { foreignKey, parentRelation, parentKey, tenantColumn } = entry.join;
  const tenant = ident(tenantColumn);
  return sql`SELECT ${entry.key}::text AS key, p.${tenant}::int AS tenant_id, COALESCE(SUM(pg_column_size(t.*)), 0)::bigint AS bytes
    FROM ${relation} t JOIN ${ident(parentRelation)} p ON p.${ident(parentKey)} = t.${ident(foreignKey)}
    WHERE p.${tenant} IN (${ids})${liveRows(parentRelation, 'p')} GROUP BY p.${tenant}`;
}

/**
 * The filter that drops soft-deleted rows (`SOFT_DELETE_RULES`) from a measurement, as an
 * ` AND NOT (...)` fragment, or nothing for a relation that has no such rule. The predicate is SQL
 * over registry constants; `alias` is `t` or `p`, never input.
 */
function liveRows(relation: string, alias: 't' | 'p'): SQL {
  const rule = SOFT_DELETE_RULES[relation];
  return rule ? sql.raw(` AND NOT (${rule.deleted(alias)})`) : sql``;
}

/** The one statement for every registry relation on one endpoint. */
export function connectionMeasureSql(entries: readonly TenantStorageEntry[], tenantIds: readonly number[]): SQL | null {
  if (entries.length === 0 || tenantIds.length === 0) return null;
  return sql.join(entries.map((entry) => entryMeasureSql(entry, tenantIds)), sql` UNION ALL `);
}

interface MeasuredRow { key: string; tenant_id: number | string; bytes: number | string }

async function measureConnection(
  env: Env,
  db: Db,
  connection: StorageConnection,
  tenantIds: readonly number[],
  registry: readonly TenantStorageEntry[],
): Promise<MeasuredRow[]> {
  const statement = connectionMeasureSql(registry.filter((entry) => entry.connection === connection), tenantIds);
  if (!statement) return [];
  return (await databaseForConnection(env, connection, db).execute(statement)).rows as unknown as MeasuredRow[];
}

/** Bytes a tenant holds in R2, summed over {@link R2_TENANT_PREFIXES}. 0 when no bucket is bound. */
export async function measureR2Bytes(env: Env, tenantId: number): Promise<number> {
  const bucket = env.UPLOADS;
  if (!bucket) return 0;
  let total = 0;
  for (const template of R2_TENANT_PREFIXES) {
    const prefix = template.replace('{tenantId}', String(tenantId));
    let cursor: string | undefined;
    for (let page = 0; page < MAX_R2_PAGES_PER_PREFIX; page++) {
      const listed = await bucket.list({ prefix, ...(cursor ? { cursor } : {}) });
      for (const object of listed.objects ?? []) total += Number(object.size ?? 0);
      if (!listed.truncated) break;
      cursor = listed.cursor;
    }
  }
  return total;
}

/**
 * Measure a page of tenants. Every requested tenant appears in the result (0 bytes when it
 * holds nothing), so the caller records a row for each and the cache entry is refreshed.
 */
export async function measureTenantStorage(
  env: Env,
  db: Db,
  tenantIds: readonly number[],
  registry: readonly TenantStorageEntry[] = TENANT_STORAGE_REGISTRY,
): Promise<Map<number, TenantStorageMeasure>> {
  const measured = new Map<number, TenantStorageMeasure>(tenantIds.map((id) => [id, { bytes: 0, byKey: {}, r2Bytes: 0 }]));
  const [primary, transactional] = await Promise.all([
    measureConnection(env, db, 'primary', tenantIds, registry),
    measureConnection(env, db, 'transactional', tenantIds, registry),
  ]);
  for (const row of [...primary, ...transactional]) {
    const tenant = measured.get(Number(row.tenant_id));
    if (!tenant) continue;
    const bytes = Number(row.bytes ?? 0);
    tenant.bytes += bytes;
    tenant.byKey[row.key] = (tenant.byKey[row.key] ?? 0) + bytes;
  }
  for (let i = 0; i < tenantIds.length; i += R2_CONCURRENCY) {
    await Promise.all(tenantIds.slice(i, i + R2_CONCURRENCY).map(async (id) => {
      const tenant = measured.get(id) as TenantStorageMeasure;
      tenant.r2Bytes = await measureR2Bytes(env, id);
      tenant.bytes += tenant.r2Bytes;
    }));
  }
  return measured;
}
