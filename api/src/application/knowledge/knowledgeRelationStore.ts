/** The `project_fact_relations` half of `knowledgeStore.ts`, upserted on (tenant, project, from, to, kind). */
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { NodeRef, StoredRelation } from '@seanhogg/builderforce-memory/knowledge';
import { projectFactRelations } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { escapeLike } from '../replay/replayFilterCompiler';
import type { KnowledgeStorePort } from './knowledgePorts';
import { DELETE_CHUNK, IN_CHUNK, type ProjectScoped } from './knowledgeStoreScoped';

/** Relations read per graph build. */
export const MAX_SCOPE_RELATIONS = 20_000;

function toRelation(row: typeof projectFactRelations.$inferSelect): StoredRelation {
  return {
    from: row.fromRef as NodeRef,
    to: row.toRef as NodeRef,
    kind: row.kind,
    weight: row.weight,
    origin: row.origin,
    ...(row.confidence != null ? { confidence: row.confidence } : {}),
    ...(row.sourceHash ? { sourceHash: row.sourceHash } : {}),
    staleAt: row.staleAt ? row.staleAt.toISOString() : null,
  };
}

/** `ref` itself or one of its sections (`ref#slug`). */
function onSource(column: AnyPgColumn, ref: string): SQL {
  return or(eq(column, ref), sql`${column} LIKE ${`${escapeLike(ref)}#%`}`)!;
}

export type KnowledgeRelationStore = Pick<
  KnowledgeStorePort,
  | 'relations' | 'upsertRelations' | 'markRelationsStale' | 'markRelationsStaleMany' | 'deleteRelationsOf' | 'deleteRelationRows'
  | 'relationsTouching' | 'humanRelationKeys' | 'deleteRelationsUnder'
>;

export function knowledgeRelationStore(db: Db, tenantId: number, projectId: number, scoped: ProjectScoped): KnowledgeRelationStore {
  return {
    async relations(rootId, factRefs) {
      const prefix = `${escapeLike(`src:${rootId}::`)}%`;
      const bySource = or(
        sql`${projectFactRelations.fromRef} LIKE ${prefix}`,
        sql`${projectFactRelations.toRef} LIKE ${prefix}`,
      );
      const refs = [...factRefs];
      const chunks: string[][] = [];
      for (let i = 0; i < refs.length; i += IN_CHUNK) chunks.push(refs.slice(i, i + IN_CHUNK));
      const predicates: SQL[] = [bySource!];
      for (const chunk of chunks) {
        predicates.push(or(inArray(projectFactRelations.fromRef, chunk), inArray(projectFactRelations.toRef, chunk))!);
      }
      const seen = new Set<string>();
      const out: StoredRelation[] = [];
      for (const predicate of predicates) {
        const rows = await db.select().from(projectFactRelations)
          .where(scoped(projectFactRelations, tenantId, predicate))
          .limit(MAX_SCOPE_RELATIONS);
        for (const row of rows) {
          if (seen.has(row.id) || out.length >= MAX_SCOPE_RELATIONS) continue;
          seen.add(row.id);
          out.push(toRelation(row));
        }
      }
      return out;
    },

    async upsertRelations(rows, createdBy) {
      if (rows.length === 0) return 0;
      await db.insert(projectFactRelations)
        .values(rows.map((r) => ({
          tenantId, projectId, fromRef: r.from, toRef: r.to, kind: r.kind, weight: r.weight, origin: r.origin,
          confidence: r.confidence ?? null, sourceHash: r.sourceHash ?? null,
          staleAt: r.staleAt ? new Date(r.staleAt) : null,
          // Authorship is a person's: only a human edge records its writer.
          createdBy: r.origin === 'human' ? createdBy : null,
        })))
        .onConflictDoUpdate({
          target: [projectFactRelations.tenantId, projectFactRelations.projectId, projectFactRelations.fromRef, projectFactRelations.toRef, projectFactRelations.kind],
          // A re-judged edge replaces its weight, confidence and hash, and is current again
          // unless the writer says otherwise. Authorship stays with the first writer.
          set: {
            weight: sql`excluded.weight`, origin: sql`excluded.origin`, confidence: sql`excluded.confidence`,
            sourceHash: sql`excluded.source_hash`, staleAt: sql`excluded.stale_at`,
          },
        });
      return rows.length;
    },

    async markRelationsStale(sourceRef, currentHash) {
      const rows = await db.update(projectFactRelations)
        .set({ staleAt: new Date() })
        .where(scoped(
          projectFactRelations, tenantId,
          eq(projectFactRelations.origin, 'model'),
          isNull(projectFactRelations.staleAt),
          // Only an edge judged from a KNOWN, different hash goes stale; one with no hash has no
          // baseline to differ from.
          isNotNull(projectFactRelations.sourceHash),
          ne(projectFactRelations.sourceHash, currentHash),
          or(onSource(projectFactRelations.fromRef, sourceRef), onSource(projectFactRelations.toRef, sourceRef)),
        ))
        .returning({ id: projectFactRelations.id });
      return rows.length;
    },

    async markRelationsStaleMany(marks) {
      let marked = 0;
      const CHUNK = 200;
      for (let i = 0; i < marks.length; i += CHUNK) {
        const values = marks.slice(i, i + CHUNK).map((m) => sql`(${m.sourceRef}, ${m.currentHash})`);
        // One statement per chunk: an edge judged from a known, different hash of the source (or one of its sections) goes stale.
        const result = await db.execute(sql`
          UPDATE project_fact_relations r SET stale_at = now()
          FROM (VALUES ${sql.join(values, sql`, `)}) AS m(ref, hash)
          WHERE r.tenant_id = ${tenantId} AND r.project_id = ${projectId}
            AND r.origin = 'model' AND r.stale_at IS NULL AND r.source_hash IS NOT NULL AND r.source_hash <> m.hash
            AND (r.from_ref = m.ref OR starts_with(r.from_ref, m.ref || '#') OR r.to_ref = m.ref OR starts_with(r.to_ref, m.ref || '#'))
        `);
        marked += (result as unknown as { rowCount?: number }).rowCount ?? 0;
      }
      return marked;
    },

    async deleteRelationsOf(refs) {
      const all = typeof refs === 'string' ? [refs] : [...refs];
      let removed = 0;
      for (let i = 0; i < all.length; i += IN_CHUNK) {
        const chunk = all.slice(i, i + IN_CHUNK);
        const rows = await db.delete(projectFactRelations)
          .where(scoped(projectFactRelations, tenantId, or(inArray(projectFactRelations.fromRef, chunk), inArray(projectFactRelations.toRef, chunk))))
          .returning({ id: projectFactRelations.id });
        removed += rows.length;
      }
      return removed;
    },

    async deleteRelationRows(rows, only) {
      let removed = 0;
      const TUPLES = 100;
      for (let i = 0; i < rows.length; i += TUPLES) {
        const tuples = rows.slice(i, i + TUPLES).map((r) => sql`(${r.from}, ${r.to}, ${r.kind})`);
        const gone = await db.delete(projectFactRelations)
          .where(scoped(
            projectFactRelations, tenantId,
            sql`(${projectFactRelations.fromRef}, ${projectFactRelations.toRef}, ${projectFactRelations.kind}) IN (${sql.join(tuples, sql`, `)})`,
            // A pack's tombstone names a MODEL leaf: an edge a person has since made their own stays.
            only?.origin ? eq(projectFactRelations.origin, only.origin) : undefined,
          ))
          .returning({ id: projectFactRelations.id });
        removed += gone.length;
      }
      return removed;
    },

    async relationsTouching(refs) {
      const out: Array<{ from: string; to: string; kind: string; origin: string }> = [];
      for (let i = 0; i < refs.length; i += IN_CHUNK) {
        const chunk = refs.slice(i, i + IN_CHUNK);
        const rows = await db.select({ from: projectFactRelations.fromRef, to: projectFactRelations.toRef, kind: projectFactRelations.kind, origin: projectFactRelations.origin })
          .from(projectFactRelations)
          .where(scoped(projectFactRelations, tenantId, or(inArray(projectFactRelations.fromRef, chunk), inArray(projectFactRelations.toRef, chunk))));
        out.push(...rows);
      }
      return out;
    },

    async humanRelationKeys(rows) {
      const out = new Set<string>();
      const froms = [...new Set(rows.map((r) => r.from))];
      const wanted = new Set(rows.map((r) => `${r.from}\u0000${r.to}\u0000${r.kind}`));
      for (let i = 0; i < froms.length; i += IN_CHUNK) {
        const found = await db.select({ from: projectFactRelations.fromRef, to: projectFactRelations.toRef, kind: projectFactRelations.kind })
          .from(projectFactRelations)
          .where(scoped(projectFactRelations, tenantId, eq(projectFactRelations.origin, 'human'), inArray(projectFactRelations.fromRef, froms.slice(i, i + IN_CHUNK))));
        for (const r of found) {
          const key = `${r.from}\u0000${r.to}\u0000${r.kind}`;
          if (wanted.has(key)) out.add(key);
        }
      }
      return out;
    },

    async deleteRelationsUnder(rootId) {
      const prefix = `${escapeLike(`src:${rootId}::`)}%`;
      let removed = 0;
      for (;;) {
        const ids = await db.select({ id: projectFactRelations.id }).from(projectFactRelations)
          .where(scoped(projectFactRelations, tenantId, or(
            sql`${projectFactRelations.fromRef} LIKE ${prefix}`,
            sql`${projectFactRelations.toRef} LIKE ${prefix}`,
          )))
          .limit(DELETE_CHUNK);
        if (ids.length === 0) break;
        const rows = await db.delete(projectFactRelations)
          .where(scoped(projectFactRelations, tenantId, inArray(projectFactRelations.id, ids.map((r) => r.id))))
          .returning({ id: projectFactRelations.id });
        removed += rows.length;
        if (ids.length < DELETE_CHUNK) break;
      }
      return removed;
    },
  };
}
