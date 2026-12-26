/**
 * Reads and writes of the `tenant_openrouter_connections` rows: the cached list, the
 * decrypted per-model key map, delete, invalidate, and the precedence stamp. Carved out of
 * `openRouterConnectionService`.
 *
 * SECRETS. Model ids, labels and ordering are public-ish metadata and are read-through cached
 * (they sit on the hot completion path via `resolveTenantLlmCredentials`). The encrypted keys
 * are NOT cached — same rule `resolveTenantVendorKeys` follows — and are only read when the
 * cached metadata says at least one connection actually has one, so a tenant with no keyed
 * connection never pays for that query.
 */
import { and, asc, eq, sql } from 'drizzle-orm';
import type { HonoEnv } from '../../env';
import { buildDatabase } from '../../infrastructure/database/connection';
import { tenantOpenRouterConnections } from '../../infrastructure/database/schema';
import { decryptSecretFromStorage } from '../../infrastructure/auth/MfaService';
import { credentialSecret } from '../integrations/credentialCrypto';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { bumpRoutingInputsVersion } from './routingInputsVersion';
import { toModelList, type OpenRouterConnection } from './openRouterConnectionModels';

type Env = HonoEnv['Bindings'];

const cacheKey = (tenantId: number): string => `openrouter-connections:${tenantId}`;

/** The columns a connection is read with, by the list and by the upsert's RETURNING. */
export const CONNECTION_COLUMNS = {
  id: tenantOpenRouterConnections.id,
  label: tenantOpenRouterConnections.label,
  models: tenantOpenRouterConnections.models,
  priority: tenantOpenRouterConnections.priority,
  keyEnc: tenantOpenRouterConnections.keyEnc,
};

/** A stored row as every non-secret consumer sees it: `hasKey`, never the key. */
export function toConnection(row: { id: number; label: string; models: unknown; priority: number | null; keyEnc: string | null }): OpenRouterConnection {
  return { id: row.id, label: row.label, models: toModelList(row.models), hasKey: !!row.keyEnc, priority: row.priority };
}

/**
 * A tenant's connections, most-preferred first (priority asc, unset last, then id) — no
 * secrets. Read-through cached: this sits on the completion path via
 * `resolveTenantLlmCredentials`, and for the overwhelming majority of tenants (who have no
 * connections at all) the cached empty array means the hot path issues no DB read whatsoever.
 * Invalidated on every write below.
 */
export async function listOpenRouterConnections(env: Env, tenantId: number): Promise<OpenRouterConnection[]> {
  return getOrSetCached(env, cacheKey(tenantId), async () => {
    try {
      const db = buildDatabase(env);
      const rows = await db
        .select(CONNECTION_COLUMNS)
        .from(tenantOpenRouterConnections)
        .where(eq(tenantOpenRouterConnections.tenantId, tenantId))
        // NULL priority = unset and MUST sort last (a set precedence always wins), then id
        // so the order is total and stable across reads.
        .orderBy(sql`${tenantOpenRouterConnections.priority} ASC NULLS LAST`, asc(tenantOpenRouterConnections.id));
      return rows.map(toConnection);
    } catch (error) {
      // A credential/routing ENRICHMENT must never 500 the completion path — degrade to
      // "no connections" exactly as the provider-key resolver does.
      reportCaughtError(error, { source: 'application/llm/openRouterConnectionService.ts', operation: 'listOpenRouterConnections' });
      return [];
    }
  }, { kvTtlSeconds: 300 });
}

/**
 * Decrypted `bare model id → tenant OpenRouter key` for every KEYED connection — the map the
 * vendor resolves a per-model key from.
 *
 * Only called when {@link listOpenRouterConnections} already reported a keyed connection, so a
 * tenant with none never pays for this query. Never cached (secrets), never throws: an
 * undecryptable row is skipped and its models simply fall back to the operator key rather than
 * failing the request.
 */
export async function resolveOpenRouterConnectionKeys(env: Env, tenantId: number): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const claimed = new Set<string>();
  let rows: Array<{ models: unknown; keyEnc: string | null }> = [];
  try {
    const db = buildDatabase(env);
    rows = await db
      .select({ models: tenantOpenRouterConnections.models, keyEnc: tenantOpenRouterConnections.keyEnc })
      .from(tenantOpenRouterConnections)
      .where(eq(tenantOpenRouterConnections.tenantId, tenantId))
      .orderBy(sql`${tenantOpenRouterConnections.priority} ASC NULLS LAST`, asc(tenantOpenRouterConnections.id));
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/openRouterConnectionService.ts', operation: 'resolveOpenRouterConnectionKeys' });
    return out;
  }
  for (const row of rows) {
    let key = '';
    if (row.keyEnc) {
      try {
        key = await decryptSecretFromStorage(row.keyEnc, credentialSecret(env), { tenantId, legacySecret: env.JWT_SECRET });
      } catch (error) {
        reportCaughtError(error, { source: 'application/llm/openRouterConnectionService.ts', operation: 'resolveOpenRouterConnectionKeys' });
      }
    }
    // The first (highest-priority) connection claims the model even when it is
    // managed-keyed or its key cannot decrypt. Otherwise a duplicate in a lower
    // keyed connection would silently change both funding and billing provenance.
    for (const model of toModelList(row.models)) {
      if (claimed.has(model)) continue;
      claimed.add(model);
      if (key) out[model] = key;
    }
  }
  return out;
}

/** Remove one connection. Returns false when it doesn't belong to this tenant. */
export async function deleteOpenRouterConnection(env: Env, tenantId: number, id: number): Promise<boolean> {
  const db = buildDatabase(env);
  const deleted = await db
    .delete(tenantOpenRouterConnections)
    .where(and(
      eq(tenantOpenRouterConnections.tenantId, tenantId),
      eq(tenantOpenRouterConnections.id, id),
    ))
    .returning({ id: tenantOpenRouterConnections.id });
  await invalidateOpenRouterConnections(env, tenantId);
  return deleted.length > 0;
}

/** Drop the cached connection list for a tenant. Exported because `byoPrecedence` writes this
 *  table's `priority` column and must invalidate the same key. */
export async function invalidateOpenRouterConnections(env: Env, tenantId: number): Promise<void> {
  await invalidateCached(env, cacheKey(tenantId)).catch((error: unknown) => {
    reportCaughtError(error, { source: 'application/llm/openRouterConnectionService.ts', operation: 'invalidateOpenRouterConnections' });
  });
  // Connections interleave with the providers in the BYO seed order (the editor reads it
  // through `GET /llm/byo-order`), and they have no row in the derived half of the routing
  // token — so bump it, AFTER the invalidation: a reader that mints the new token then
  // reloads the connections rather than caching the old list under it.
  await bumpRoutingInputsVersion(env, tenantId);
}

/** Stamp one connection's precedence. Used only by `byoPrecedence.setByoPrecedence`, which
 *  owns the shared integer space across this table and `tenant_llm_provider_keys`. */
export async function setOpenRouterConnectionPriority(
  env: Env,
  tenantId: number,
  ranks: ReadonlyMap<number, number | null>,
): Promise<void> {
  if (ranks.size === 0) return;
  const db = buildDatabase(env);
  for (const [id, priority] of ranks) {
    await db
      .update(tenantOpenRouterConnections)
      .set({ priority, updatedAt: sql`NOW()` })
      .where(and(
        eq(tenantOpenRouterConnections.tenantId, tenantId),
        eq(tenantOpenRouterConnections.id, id),
      ));
  }
  await invalidateOpenRouterConnections(env, tenantId);
}
