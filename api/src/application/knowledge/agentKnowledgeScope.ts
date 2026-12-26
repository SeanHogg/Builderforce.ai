/**
 * agentKnowledgeScope — a workforce agent's own documents as a BFKP scope (OWN-G010,
 * docs/specs/own-model.md §5 "Run context": `agent_knowledge_chunks` folds into BFKP).
 *
 * The scope id is `agent:<agentId>` (`@builderforce/agent-run` `agentRecallScope`, the one spelling).
 * Its rows are knowledge FACTS of the agent’s project or account (`project_facts`):
 *
 *   key      `agent:<agentId>#<ordinal, zero-padded to 6>` — the scope's namespace, so a read is one
 *            prefix scan and the chunk order survives a text sort;
 *   content  the chunk text; source {@link AGENT_KNOWLEDGE_SOURCE}; origin `agent`; no file anchors
 *            (a document chunk is about no file of the repository, so no root's graph claims it).
 *
 * Project facts are written through `writeKnowledge` (the one knowledge writer: origin, bounds and the version
 * bump apply) and read here. Migration 1424 copied the existing chunks into the same keys. The
 * scope has no `knowledge_scopes` row on purpose: that table lists REVIEWED roots, and every
 * reader of it (the recall plan, the graph views) would try to build a graph for `agent:` as a
 * root. Account facts have no project graph. Active owner memberships govern their ownership.
 */
import { asc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { agentRecallScope } from '@builderforce/agent-run';
import { inTransaction, type Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { agentKnowledgeChunks, ideAgents, projectFacts, tenantMembers } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { roleRefusal } from '../../domain/shared/roleRefusal';
import { escapeLike } from '../replay/replayFilterCompiler';
import { knowledgeWritePortsFor } from './knowledgeWritePorts';
import { MAX_KNOWLEDGE_WRITE_ROWS, writeKnowledge } from './writeKnowledge';

/** The `source` every fact of an agent scope carries. */
export const AGENT_KNOWLEDGE_SOURCE = 'agent-knowledge';

/** Digits the ordinal is padded to in a fact key (migration 1424 pads the same). */
export const AGENT_FACT_ORDINAL_DIGITS = 6;

/** The key prefix of one agent's facts. */
export function agentFactKeyPrefix(agentId: string): string {
  return `${agentRecallScope(agentId)}#`;
}

/** The key of one chunk of an agent's knowledge. */
export function agentFactKey(agentId: string, ordinal: number): string {
  return `${agentFactKeyPrefix(agentId)}${String(ordinal).padStart(AGENT_FACT_ORDINAL_DIGITS, '0')}`;
}

/** Where an agent's knowledge lives: the agent's tenant and project. */
export interface AgentKnowledgeHome {
  tenantId: number;
  projectId: number | null;
}

/** The live facts of an agent scope, in chunk order. */
export async function readAgentScopeFacts(db: Db, home: AgentKnowledgeHome, agentId: string): Promise<Array<{ id: string; text: string }>> {
  const rows = await db
    .select({ key: projectFacts.key, content: projectFacts.content })
    .from(projectFacts)
    .where(scopedToTenant(
      projectFacts,
      home.tenantId,
      home.projectId === null ? isNull(projectFacts.projectId) : eq(projectFacts.projectId, home.projectId),
      ...(home.projectId === null ? [eq(projectFacts.accountAgentId, agentId)] : []),
      sql`${projectFacts.key} LIKE ${`${escapeLike(agentFactKeyPrefix(agentId))}%`}`,
      isNull(projectFacts.supersededBy),
      or(isNull(projectFacts.expiresAt), gt(projectFacts.expiresAt, new Date())),
    ))
    .orderBy(asc(projectFacts.key));
  return rows.map((r) => ({ id: r.key, text: r.content }));
}

/**
 * REPLACE an agent scope's facts with `texts` (re-ingest is idempotent): the new chunks are written
 * through `writeKnowledge` in bounded batches, then the keys the new set no longer has are deleted.
 * Facts are not embedded inline (one provider call per chunk); the embedding sweep backfills them.
 * Returns the chunks written.
 */
export async function replaceAgentScopeFacts(env: Env, db: Db, home: AgentKnowledgeHome, agentId: string, texts: readonly string[], ownerId?: string): Promise<number> {
  if (home.projectId === null) {
    return inTransaction(db, async (tx) => {
      const [agent] = await tx.select({ id: ideAgents.id }).from(ideAgents)
        .where(scopedToTenant(ideAgents, home.tenantId, eq(ideAgents.id, agentId), isNull(ideAgents.projectId)))
        .for('update');
      if (!agent) throw new Error('Agent home changed');
      const [owner] = ownerId ? await tx.select({ userId: tenantMembers.userId }).from(tenantMembers)
        .where(scopedToTenant(tenantMembers, home.tenantId, eq(tenantMembers.userId, ownerId),
          eq(tenantMembers.role, 'owner'), eq(tenantMembers.isActive, true))).for('share') : [];
      if (!owner) throw roleRefusal('owner', { action: 'replace account knowledge' });
      // During rollout 1433 mirrors these writes to account facts in this transaction.
      // Retain the rows for workers still reading the old table until the contract migration.
      await tx.delete(agentKnowledgeChunks).where(scopedToTenant(
        agentKnowledgeChunks, home.tenantId, eq(agentKnowledgeChunks.agentId, agentId),
      ));
      for (let offset = 0; offset < texts.length; offset += MAX_KNOWLEDGE_WRITE_ROWS) {
        await tx.insert(agentKnowledgeChunks).values(texts.slice(offset, offset + MAX_KNOWLEDGE_WRITE_ROWS).map((chunkText, i) => ({
          id: crypto.randomUUID(), tenantId: home.tenantId, agentId, ordinal: offset + i, chunkText,
        })));
      }
      return texts.length;
    });
  }
  const { store, extracted } = knowledgeWritePortsFor(env, db, home.tenantId, home.projectId);
  const before = await readAgentScopeFacts(db, home, agentId);
  const facts = texts.map((content, i) => ({
    key: agentFactKey(agentId, i), content, source: AGENT_KNOWLEDGE_SOURCE, origin: 'agent' as const, fileAnchors: [],
  }));
  let written = 0;
  for (let i = 0; i < facts.length; i += MAX_KNOWLEDGE_WRITE_ROWS) {
    const result = await writeKnowledge(
      { env, db, tenantId: home.tenantId, projectId: home.projectId, store, blobs: extracted, userId: null, embedFacts: false },
      { facts: facts.slice(i, i + MAX_KNOWLEDGE_WRITE_ROWS) },
    );
    written += result.factsWritten;
  }
  const kept = new Set(facts.map((f) => f.key));
  const dropped = before.map((f) => f.id).filter((key) => !kept.has(key));
  if (dropped.length > 0) await store.deleteFactsByKeys(dropped, { userId: null, admin: true });
  return written;
}

/** Narrow a nullable project to an agent knowledge home. */
export function agentKnowledgeHome(tenantId: number, projectId: number | null | undefined): AgentKnowledgeHome | null {
  return projectId === null || (projectId !== undefined && projectId > 0) ? { tenantId, projectId } : null;
}
