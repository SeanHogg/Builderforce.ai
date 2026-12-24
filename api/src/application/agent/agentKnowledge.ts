/**
 * Agent knowledge ingestion + recall — the data provider behind the AgentSpec
 * `memory.recalledContext` field (compile primitive Phase C3, see
 * DONE.md, 2026-10-25 docs-cleanup entry).
 *
 * Ingest: proprietary documents → chunked (shared `chunkText`) → stored as the agent's BFKP
 * scope `agent:<agentId>` (`knowledge/agentKnowledgeScope.ts`, OWN-G010) when the agent has a
 * project, else in `agent_knowledge_chunks` (kept, not dropped, for agents with no project until
 * the contract migration of a later push). Recall: at inference, the agent's chunks are loaded
 * (read-through cached, invalidated on ingest) and ranked against the user's query
 * through the API's one lexical retrieval seam (`retrieveLexical`); the top-K are
 * assembled into a grounded context block that `buildAgentSystemPrompt`/
 * `buildAgentInference` lower into the system prompt. The chunker is the package's
 * `chunkText` (the same one its ingestion pipeline uses), so neither the chunker nor
 * the ranking is duplicated here.
 */
import { and, asc, eq, gt, isNull, or } from 'drizzle-orm';
import { chunkText } from '@seanhogg/builderforce-memory/retrieval';
import type { Env } from '../../env';
import { retrieveLexical } from '../knowledge/lexicalRetriever';
import { bumpCacheVersion, getCacheVersion, getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { sha256Hex } from '../../domain/shared/hash';
import type { Db } from '../../infrastructure/database/connection';
import { agentKnowledgeChunks, ideAgents } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { agentKnowledgeHome, readAgentScopeFacts, replaceAgentScopeFacts, type AgentKnowledgeHome } from '../knowledge/agentKnowledgeScope';

export interface KnowledgeChunk {
  id: string;
  text: string;
}

/** Default number of chunks recalled and injected at inference. */
export const RECALL_TOP_K = 5;

const cacheKey = (tenantId: number, agentId: string) => `agent_knowledge:chunks:${tenantId}:${agentId}`;

/** The agent's knowledge version token — bumped by every ingest, folded into every recall key. */
const versionKey = (tenantId: number, agentId: string) => `agent_knowledge:${tenantId}:${agentId}`;

/** How long one recall answer is reused. Long enough to cover a whole tool loop on one
 *  user message; an ingest orphans it at once through the version token. */
const RECALL_CACHE = { kvTtlSeconds: 1_800, l1TtlMs: 300_000 } as const;

/** The query as recall keys it: whitespace collapsed, case folded (BM25 ignores both). */
export function normalizeRecallQuery(query: string): string {
  return query.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Pure: pick the top-K most relevant chunks for `query` (Okapi BM25) and assemble
 * the recalled-context block. Returns '' when the query is empty, there are no
 * chunks, or nothing overlaps. Unit-testable without a DB.
 *
 * `chunks` is prescoped: it is one agent's set, read by `loadAgentChunks` under
 * `scopedToTenant(tenantId, agentId)`, so tenant + agent scope is enforced in that SQL.
 */
export function selectRecallContext(query: string, chunks: KnowledgeChunk[], topK: number = RECALL_TOP_K): string {
  return retrieveLexical(query, chunks, { topK, scope: 'prescoped' })
    .map((p) => p.text)
    .join('\n\n');
}

/** Pure: split documents into storage-ready chunk texts (drops empties). */
export function chunkDocuments(docs: ReadonlyArray<{ text: string }>): string[] {
  return docs.flatMap((d) => chunkText(d.text).map((c) => c.text)).filter((t) => t.trim().length > 0);
}

/** The agent's tenant and the knowledge home its project gives it (null: an agent with no project). */
async function agentHomeOf(db: Db, tenantId: number, agentId: string): Promise<{ tenantId: number; home: AgentKnowledgeHome | null } | null> {
  const [agent] = await db.select({ tenantId: ideAgents.tenantId, projectId: ideAgents.projectId }).from(ideAgents).where(
    scopedToTenant(ideAgents, tenantId, eq(ideAgents.id, agentId)),
  ).limit(1);
  return agent ? { tenantId: agent.tenantId, home: agentKnowledgeHome(agent.tenantId, agent.projectId) } : null;
}

/**
 * Load an agent's stored chunks, read-through cached (stable until re-ingest). An agent with a
 * project reads its BFKP scope (`agent:<agentId>`, `knowledge/agentKnowledgeScope.ts`); one with
 * none still reads `agent_knowledge_chunks`, which is kept (not dropped) until the contract
 * migration of a later push moves those agents too.
 */
export async function loadAgentChunks(env: Env, db: Db, tenantId: number, agentId: string): Promise<KnowledgeChunk[]> {
  return getOrSetCached(
    env,
    cacheKey(tenantId, agentId),
    async () => {
      const agent = await agentHomeOf(db, tenantId, agentId);
      if (agent?.home) return readAgentScopeFacts(db, agent.home, agentId);
      const rows = await db
        .select({ id: agentKnowledgeChunks.id, chunkText: agentKnowledgeChunks.chunkText })
        .from(agentKnowledgeChunks)
        .where(scopedToTenant(
          agentKnowledgeChunks,
          tenantId,
          eq(agentKnowledgeChunks.agentId, agentId),
          or(isNull(agentKnowledgeChunks.expiresAt), gt(agentKnowledgeChunks.expiresAt, new Date())),
        ))
        .orderBy(asc(agentKnowledgeChunks.ordinal));
      return rows.map((r) => ({ id: r.id, text: r.chunkText }));
    },
    { kvTtlSeconds: 300, l1TtlMs: 60_000 },
  );
}

/**
 * Recall the grounded context for `query` from an agent's ingested knowledge.
 * Returns '' when the agent has no knowledge or nothing is relevant — so callers
 * can pass it straight to `recalledContext` (the lowering renders nothing for '').
 *
 * Memoised per (agent, normalised query, topK, knowledge version token): a tool loop
 * re-resolves the workforce model on EVERY turn with the same latest user message, and
 * the recall rides that message (`gatewayChatSupport`), so it must come back byte-identical
 * or the prompt-cache prefix breaks at that message on every turn. With the memo it changes
 * only when the user's message does (once per user turn) or an ingest bumps the token.
 */
export async function recallAgentKnowledge(
  env: Env,
  db: Db,
  tenantId: number,
  agentId: string,
  query: string,
  topK: number = RECALL_TOP_K,
): Promise<string> {
  const normalized = normalizeRecallQuery(query);
  if (!normalized) return '';
  const [version, queryHash] = await Promise.all([
    getCacheVersion(env, versionKey(tenantId, agentId)),
    sha256Hex(normalized),
  ]);
  return getOrSetCached(
    env,
    `agent_knowledge:recall:${tenantId}:${agentId}:v:${version}:k${topK}:${queryHash}`,
    async () => selectRecallContext(normalized, await loadAgentChunks(env, db, tenantId, agentId), topK),
    RECALL_CACHE,
  );
}

/**
 * Ingest documents for an agent: chunk → REPLACE the agent's chunk set → invalidate
 * the recall cache. Replace (not append) makes re-ingest idempotent. Returns the
 * number of chunks stored. Single bulk insert (one multi-row VALUES, the Drizzle
 * equivalent of the previous UNNEST) — no per-chunk round-trip.
 */
export async function ingestAgentKnowledge(
  env: Env,
  db: Db,
  tenantId: number,
  agentId: string,
  docs: ReadonlyArray<{ text: string }>,
  source?: string,
): Promise<number> {
  const texts = chunkDocuments(docs);
  const agent = await agentHomeOf(db, tenantId, agentId);
  if (!agent) throw new Error('agent not found');
  if (agent.home) {
    // The BFKP scope is the agent's store (OWN-G010): written through the one knowledge writer.
    await replaceAgentScopeFacts(env, db, agent.home, agentId, texts);
    await invalidateCached(env, cacheKey(tenantId, agentId));
    await bumpCacheVersion(env, versionKey(tenantId, agentId));
    return texts.length;
  }
  await db.delete(agentKnowledgeChunks).where(
    scopedToTenant(agentKnowledgeChunks, tenantId, eq(agentKnowledgeChunks.agentId, agentId)),
  );
  if (texts.length > 0) {
    await db.insert(agentKnowledgeChunks).values(
      texts.map((text, i) => ({
        id: crypto.randomUUID(),
        tenantId: agent.tenantId,
        agentId,
        ordinal: i,
        chunkText: text,
        source: source ?? null,
      })),
    );
  }
  await invalidateCached(env, cacheKey(tenantId, agentId));
  // Orphans every memoised recall over the old chunk set (`recallAgentKnowledge`).
  await bumpCacheVersion(env, versionKey(tenantId, agentId));
  return texts.length;
}
