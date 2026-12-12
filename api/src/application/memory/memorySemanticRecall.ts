/**
 * The semantic arm of governed recall: a pgvector ANN read over each memory store,
 * fused with the lexical arm on the shared retrieval formula.
 *
 * Kept separate from `memoryService` so the service stays "resolve the scope chain,
 * union the stores, dedupe by specificity" and this file stays "given a scope and a
 * query vector, which rows are closest". The two stores differ only in their table
 * and scope predicate, so they share one query builder here rather than growing two
 * near-identical blocks inside the service.
 */

import { and, asc, eq, gt, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../infrastructure/database/connection';
import { agentMemory, projectFacts, runDeltaFindings } from '../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant, type TenantOwnedTable } from '../../infrastructure/database/tenantScope';
import { MEMORY_EMBEDDING_FINGERPRINT } from './memoryEmbedding';
import { agentMemoryScopeClause } from './agentMemoryFacts';
import type { BackfillStore } from './memoryEmbeddingPolicy';

/** A store's vector column and the ONE fingerprint column that says what produced it. */
interface EmbeddingColumns {
  vector: PgColumn;
  fingerprint: PgColumn;
}
const AGENT_MEMORY_EMBEDDING: EmbeddingColumns = { vector: agentMemory.embedding1024, fingerprint: agentMemory.embedding1024Fingerprint };
const PROJECT_FACTS_EMBEDDING: EmbeddingColumns = { vector: projectFacts.embedding1024, fingerprint: projectFacts.embedding1024Fingerprint };

/** Rows whose vector may be compared with a query vector: the stamp is the current embedder's. A NULL or foreign stamp is stale. */
const currentVector = (col: EmbeddingColumns) => eq(col.fingerprint, MEMORY_EMBEDDING_FINGERPRINT);

/** Rows the sweep must (re-)embed: no stamp at all (never embedded, or written before the fingerprint policy) or another embedder's. */
export const staleVector = (fingerprint: PgColumn) => or(isNull(fingerprint), ne(fingerprint, MEMORY_EMBEDDING_FINGERPRINT));

/** One candidate from either arm, before fusion. */
export interface RecalledRow {
  /** Stable identity for fusion — the store plus the row's key. */
  id: string;
  key: string;
  content: string;
  scopeKind: string;
  origin: string;
  expiresAt: Date | null;
  /** Cosine similarity in [0,1] for a semantic hit; 0 for a lexical-only hit. */
  vectorScore: number;
  importance: number;
  updatedAt: Date | null;
}

/** `1 - cosine_distance`, floored at 0 so a fused score never goes negative. */
const similarity = (column: SQL | ReturnType<typeof sql>, literal: string) =>
  sql<number>`greatest(0, 1 - (${column} <=> ${literal}::vector))`;

/** Rows still in force: no expiry, or an expiry in the future.
 *  Typed against the column, not against ONE table's column — both stores carry the
 *  same nullable `expires_at` and the predicate is the same sentence about either. */
const unexpired = (expiresAt: PgColumn) => or(isNull(expiresAt), gt(expiresAt, new Date()));

/**
 * The scoped store's ANN arm: the `limit` nearest rows in the given scopes whose
 * vector carries the current embedder's fingerprint. Ordering is by distance, so a relevant row
 * outside any importance window is reachable — the whole point of 1134.
 */
export async function annRecallScoped(
  db: Db,
  tenantId: number,
  scopes: ReadonlyArray<{ kind: string; id: number; ref?: string }>,
  queryVector: string,
  limit: number,
): Promise<RecalledRow[]> {
  if (scopes.length === 0) return [];
  const col = AGENT_MEMORY_EMBEDDING;
  const inSpace = currentVector(col);
  const scopeClause = agentMemoryScopeClause(scopes);
  const rows = await db
    .select({
      key: agentMemory.key,
      content: agentMemory.content,
      scopeKind: agentMemory.scopeKind,
      origin: agentMemory.origin,
      expiresAt: agentMemory.expiresAt,
      importance: agentMemory.importance,
      updatedAt: agentMemory.updatedAt,
      score: similarity(sql`${col.vector}`, queryVector),
    })
    .from(agentMemory)
    .where(
      scopedToTenant(
        agentMemory,
        tenantId,
        scopeClause,
        unexpired(agentMemory.expiresAt),
        inSpace,
      ),
    )
    .orderBy(sql`${col.vector} <=> ${queryVector}::vector`)
    .limit(limit);
  return rows.map((r) => ({
    id: `scoped:${r.scopeKind}:${r.key}`,
    key: r.key,
    content: r.content,
    scopeKind: r.scopeKind,
    origin: r.origin,
    expiresAt: r.expiresAt ? new Date(r.expiresAt) : null,
    vectorScore: Number(r.score ?? 0),
    importance: Number(r.importance ?? 0.5),
    updatedAt: r.updatedAt ? new Date(r.updatedAt) : null,
  }));
}

/** The project store's ANN arm. Q&A cache rows are excluded, as in lexical recall. */
export async function annRecallProject(
  db: Db,
  tenantId: number,
  projectId: number,
  queryVector: string,
  limit: number,
  qaCacheSource: string,
): Promise<Array<Pick<RecalledRow, 'key' | 'vectorScore'>>> {
  const col = PROJECT_FACTS_EMBEDDING;
  const inSpace = currentVector(col);
  const rows = await db
    .select({ key: projectFacts.key, score: similarity(sql`${col.vector}`, queryVector) })
    .from(projectFacts)
    .where(
      scopedToTenant(
        projectFacts,
        tenantId,
        eq(projectFacts.projectId, projectId),
        sql`${projectFacts.source} <> ${qaCacheSource}`,
        // A retired fact is already gone (1242). Hydration re-applies this; the
        // ANN arm must not nominate a superseded row for the join to only drop.
        isNull(projectFacts.supersededBy),
        unexpired(projectFacts.expiresAt),
        inSpace,
      ),
    )
    .orderBy(sql`${col.vector} <=> ${queryVector}::vector`)
    .limit(limit);
  return rows.map((row) => ({ key: row.key, vectorScore: Number(row.score ?? 0) }));
}

/**
 * Rows whose vector is STALE — no fingerprint (never embedded, or written before the fingerprint
 * policy) or another embedder's — by id after `afterId`: the backfill's KEYSET claim. A keyset walk
 * moves past a row whose embed keeps failing (an oldest-first claim would re-serve it at the head
 * of every pass); the sweep persists the last id and wraps to the start when a lap completes.
 */
export async function staleEmbeddings(
  db: Db,
  store: BackfillStore,
  afterId: string,
  limit: number,
): Promise<Array<{ id: string; key: string; content: string }>> {
  const s = KEYSET_STORES[store];
  return db
    .select({ id: s.id, key: s.key, content: s.content })
    .from(s.table)
    // DECLARED cross-tenant: the backfill is a platform sweep and there is no tenant to scope
    // by — the claim set is "every stale row", deployment-wide. The vector it writes is derived
    // from content the row already holds, so nothing crosses a tenant boundary; recall stays
    // tenant-scoped in the two ANN reads above.
    .where(acrossTenants(s.table, 'scheduled_sweep', staleVector(s.fingerprint), afterId ? gt(s.id, afterId) : undefined))
    .orderBy(asc(s.id))
    .limit(limit) as unknown as Promise<Array<{ id: string; key: string; content: string }>>;
}

/** One relation the keyset claim walks: its id, the text it embeds, and the fingerprint column that decides whether it is stale. */
interface KeysetStore {
  table: PgTable & TenantOwnedTable;
  id: PgColumn;
  key: PgColumn;
  content: PgColumn;
  fingerprint: PgColumn;
}

/**
 * The keyset-claim descriptor of every {@link BackfillStore}: adding a store is a row here. Run-delta findings
 * (PRD 41 §C14, 1344): their `key` is the rule and `content` the card text.
 */
const KEYSET_STORES: Readonly<Record<BackfillStore, KeysetStore>> = {
  agent_memory: {
    table: agentMemory, id: agentMemory.id, key: agentMemory.key, content: agentMemory.content,
    fingerprint: AGENT_MEMORY_EMBEDDING.fingerprint,
  },
  project_facts: {
    table: projectFacts, id: projectFacts.id, key: projectFacts.key, content: projectFacts.content,
    fingerprint: PROJECT_FACTS_EMBEDDING.fingerprint,
  },
  run_delta_findings: {
    table: runDeltaFindings, id: runDeltaFindings.id, key: runDeltaFindings.ruleId, content: runDeltaFindings.cardText,
    fingerprint: runDeltaFindings.embeddingFingerprint,
  },
};
