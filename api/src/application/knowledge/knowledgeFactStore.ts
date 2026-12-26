/**
 * The `project_facts` half of `knowledgeStore.ts`: the facts anchored to a root's sources, their authors and sources, and
 * their deletes. Every fact WRITE goes through `upsertProjectFact`, reached from `writeKnowledge`.
 */
import { eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { factRef, type StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import { projectFacts } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { pathKey } from '../llm/projectFactsCodemap';
import { QA_CACHE_SOURCE } from '../llm/projectFactsStore';
import type { KnowledgeStorePort } from './knowledgePorts';
import { DELETE_CHUNK, IN_CHUNK, type ProjectScoped } from './knowledgeStoreScoped';

/** Anchored facts read per graph build (the newest win past it). */
export const MAX_SCOPE_FACTS = 5_000;

type FactOriginColumn = 'model' | 'human' | 'agent' | null;

/** A row's knowledge origin: the stored one, else `human` when a person is recorded, else `agent`. */
export function factOriginOf(origin: FactOriginColumn | undefined, createdBy: string | null | undefined): StoredFact['origin'] {
  return origin ?? (createdBy ? 'human' : 'agent');
}

export type KnowledgeFactStore = Pick<KnowledgeStorePort, 'facts' | 'deleteFactsByKeys' | 'factSources' | 'deleteFactsBySource' | 'factAuthors' | 'factAuthor'>;

/** `deleteRelationsOf` is the relation adapter's: a fact's relations go before the fact. */
export function knowledgeFactStore(
  db: Db, tenantId: number, scoped: ProjectScoped, deleteRelationsOf: KnowledgeStorePort['deleteRelationsOf'],
): KnowledgeFactStore {
  return {
    async facts(paths) {
      if (paths.size === 0) return [];
      const wanted = new Set([...paths].map(pathKey));
      const now = new Date();
      const rows = await db
        .select({
          key: projectFacts.key, content: projectFacts.content, source: projectFacts.source, importance: projectFacts.importance,
          fileAnchors: projectFacts.fileAnchors, updatedAt: projectFacts.updatedAt, createdBy: projectFacts.createdBy, origin: projectFacts.origin,
        })
        .from(projectFacts)
        .where(scoped(
          projectFacts, tenantId,
          isNull(projectFacts.supersededBy),
          sql`${projectFacts.fileAnchors} IS NOT NULL`,
          ne(projectFacts.source, QA_CACHE_SOURCE),
          or(isNull(projectFacts.expiresAt), gt(projectFacts.expiresAt, now)),
        ))
        // A batch write stamps every fact with one time, so the key (unique in the project) decides which of them the limit keeps.
        .orderBy(sql`${projectFacts.updatedAt} DESC`, projectFacts.key)
        .limit(MAX_SCOPE_FACTS);
      const out: StoredFact[] = [];
      for (const r of rows) {
        const anchors = (r.fileAnchors ?? []).filter((a) => typeof a?.path === 'string');
        if (!anchors.some((a) => wanted.has(pathKey(a.path)))) continue;
        out.push({
          key: r.key, content: r.content, source: r.source, importance: r.importance,
          origin: factOriginOf(r.origin, r.createdBy),
          fileAnchors: anchors.map((a) => ({
            path: a.path,
            ...(typeof a.line === 'number' ? { line: a.line } : {}),
            ...(a.contentHash ? { contentHash: a.contentHash } : {}),
          })),
          updatedAt: r.updatedAt.toISOString(),
          createdBy: r.createdBy ?? null,
        });
      }
      return out;
    },

    async deleteFactsByKeys(keys, actor, opts) {
      const deleted: string[] = [];
      const distinct = [...new Set(keys.map((k) => k.trim().slice(0, 255)))];
      for (let i = 0; i < distinct.length; i += IN_CHUNK) {
        const batch = distinct.slice(i, i + IN_CHUNK);
        // The author rule, in SQL: an authorless fact, the actor's own, or any fact for an admin.
        const mayDelete = or(
          isNull(projectFacts.createdBy),
          actor.userId ? eq(projectFacts.createdBy, actor.userId) : undefined,
          actor.admin ? sql`true` : undefined,
        )!;
        const allowed = await db.select({ key: projectFacts.key }).from(projectFacts)
          .where(scoped(projectFacts, tenantId, inArray(projectFacts.key, batch), mayDelete));
        if (allowed.length === 0) continue;
        const allowedKeys = allowed.map((r) => r.key);
        // A pack passes `keepRelations`: it decides, per relation, which of them are its root's alone (see `removeRows`).
        if (!opts?.keepRelations) await deleteRelationsOf(allowedKeys.map((k) => factRef(k)));
        const gone = await db.delete(projectFacts)
          .where(scoped(projectFacts, tenantId, inArray(projectFacts.key, allowedKeys), mayDelete))
          .returning({ key: projectFacts.key });
        deleted.push(...gone.map((r) => r.key));
      }
      return deleted;
    },

    async factSources(keys) {
      const out = new Map<string, string>();
      const distinct = [...new Set(keys.map((k) => k.trim().slice(0, 255)))];
      for (let i = 0; i < distinct.length; i += IN_CHUNK) {
        const rows = await db.select({ key: projectFacts.key, source: projectFacts.source }).from(projectFacts)
          .where(scoped(projectFacts, tenantId, inArray(projectFacts.key, distinct.slice(i, i + IN_CHUNK))));
        for (const r of rows) out.set(r.key, r.source);
      }
      return out;
    },

    async deleteFactsBySource(source) {
      const deleted: string[] = [];
      let relations = 0;
      for (;;) {
        // Bounded batches by id: one unbounded DELETE could hold a pack's every fact in one statement.
        const batch = await db.select({ id: projectFacts.id, key: projectFacts.key }).from(projectFacts)
          .where(scoped(projectFacts, tenantId, eq(projectFacts.source, source)))
          .limit(DELETE_CHUNK);
        if (batch.length === 0) break;
        // This batch's relations go BEFORE its facts: a failure between the two leaves facts
        // (still selected by source on the retry), never a relation pointing at a deleted fact.
        relations += await deleteRelationsOf(batch.map((r) => factRef(r.key)));
        const rows = await db.delete(projectFacts)
          .where(scoped(projectFacts, tenantId, inArray(projectFacts.id, batch.map((r) => r.id))))
          .returning({ key: projectFacts.key });
        deleted.push(...rows.map((r) => r.key));
        if (batch.length < DELETE_CHUNK) break;
      }
      return { keys: deleted, relations };
    },

    async factAuthors(keys) {
      const out = new Map<string, string | null>();
      const distinct = [...new Set(keys.map((k) => k.trim().slice(0, 255)))];
      for (let i = 0; i < distinct.length; i += IN_CHUNK) {
        const rows = await db.select({ key: projectFacts.key, createdBy: projectFacts.createdBy }).from(projectFacts)
          .where(scoped(projectFacts, tenantId, inArray(projectFacts.key, distinct.slice(i, i + IN_CHUNK))));
        for (const r of rows) out.set(r.key, r.createdBy ?? null);
      }
      return out;
    },

    async factAuthor(key) {
      const [row] = await db.select({ createdBy: projectFacts.createdBy }).from(projectFacts)
        .where(scoped(projectFacts, tenantId, eq(projectFacts.key, key.trim().slice(0, 255))))
        .limit(1);
      return row ? row.createdBy ?? null : undefined;
    },
  };
}
