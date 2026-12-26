/** The `knowledge_scopes` half of `knowledgeStore.ts`: one row per reviewed root of the project. */
import { eq, sql } from 'drizzle-orm';
import type { MeasuredWith } from '@seanhogg/builderforce-memory/knowledge';
import { knowledgeScopes } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import type { KnowledgeScope, KnowledgeStorePort } from './knowledgePorts';
import type { ProjectScoped } from './knowledgeStoreScoped';

function toScopeRecord(row: typeof knowledgeScopes.$inferSelect): KnowledgeScope {
  return {
    rootId: row.rootId,
    title: row.title ?? row.rootId,
    packs: [...row.packs],
    ...(row.lastDigest ? { lastDigest: row.lastDigest } : {}),
    ...(row.previousDigest ? { previousDigest: row.previousDigest } : {}),
    ...(row.commitSha ? { commitSha: row.commitSha } : {}),
    ...(row.previousCommitSha ? { previousCommitSha: row.previousCommitSha } : {}),
    ...(row.lastReviewedAt ? { lastReviewedAt: row.lastReviewedAt.toISOString() } : {}),
    ...(row.provenance ? { provenance: row.provenance } : {}),
    ...measuredOf(row.extractorVersion, row.toolVersions, 'measured'),
    ...measuredOf(row.previousExtractorVersion, row.previousToolVersions, 'previousMeasured'),
  };
}

/** Memory's `MeasuredWith` from its two columns (both or neither: half a record is unknown). */
function measuredOf<K extends 'measured' | 'previousMeasured'>(
  extractorVersion: string | null, toolVersions: Record<string, string> | null, key: K,
): Partial<Record<K, MeasuredWith>> {
  return extractorVersion && toolVersions ? { [key]: { extractorVersion, toolVersions } } as Record<K, MeasuredWith> : {};
}

export type KnowledgeScopeStore = Pick<KnowledgeStorePort, 'scopes' | 'scope' | 'upsertScope' | 'deleteScope'>;

export function knowledgeScopeStore(db: Db, tenantId: number, projectId: number, scoped: ProjectScoped): KnowledgeScopeStore {
  return {
    async scopes() {
      const rows = await db.select().from(knowledgeScopes).where(scoped(knowledgeScopes, tenantId)).orderBy(knowledgeScopes.rootId);
      return rows.map(toScopeRecord);
    },

    async scope(rootId) {
      const [row] = await db.select().from(knowledgeScopes).where(scoped(knowledgeScopes, tenantId, eq(knowledgeScopes.rootId, rootId))).limit(1);
      return row ? toScopeRecord(row) : null;
    },

    async upsertScope(scope) {
      const values = {
        tenantId, projectId, rootId: scope.rootId, title: scope.title?.slice(0, 255) || scope.rootId.slice(0, 255), packs: [...scope.packs],
        lastDigest: scope.lastDigest ?? null,
        lastReviewedAt: scope.lastReviewedAt ? new Date(scope.lastReviewedAt) : null,
        provenance: scope.provenance ?? null,
        // What the review was measured with describes the review at `lastDigest`: stored only with a digest.
        extractorVersion: scope.lastDigest ? scope.measured?.extractorVersion ?? null : null,
        toolVersions: scope.lastDigest ? scope.measured?.toolVersions ?? null : null,
        // The commit the review at `lastDigest` ran at: stored only with a digest, like `measured`.
        commitSha: scope.lastDigest ? scope.commitSha ?? null : null,
      };
      // A digest write states what ITS review was measured with (memory's local-store rule, PRD 41 §C9): unstated is
      // unknown, even for the same digest — a pack re-sent by a current client carries it again. A NEW digest moves the
      // stored measurement to `previous_*` with the digest.
      const isNewDigest = sql`${knowledgeScopes.lastDigest} IS DISTINCT FROM ${scope.lastDigest ?? null}`;
      await db.insert(knowledgeScopes).values(values).onConflictDoUpdate({
        target: [knowledgeScopes.tenantId, knowledgeScopes.projectId, knowledgeScopes.rootId],
        set: {
          title: values.title, packs: values.packs,
          // Only a scope write that states provenance (a pack upload) replaces it; a review's write leaves it.
          ...(scope.provenance ? { provenance: scope.provenance } : {}),
          // A scope write without a digest (an aborted review) keeps the last good one. A NEW
          // digest moves the stored one to `previous_digest` — Compare's baseline; the same
          // digest again (a re-sent final chunk) leaves both as they are.
          ...(scope.lastDigest ? {
            lastDigest: scope.lastDigest,
            previousDigest: sql`CASE WHEN ${knowledgeScopes.lastDigest} IS DISTINCT FROM ${scope.lastDigest} THEN ${knowledgeScopes.lastDigest} ELSE ${knowledgeScopes.previousDigest} END`,
            previousExtractorVersion: sql`CASE WHEN ${isNewDigest} THEN ${knowledgeScopes.extractorVersion} ELSE ${knowledgeScopes.previousExtractorVersion} END`,
            previousToolVersions: sql`CASE WHEN ${isNewDigest} THEN ${knowledgeScopes.toolVersions} ELSE ${knowledgeScopes.previousToolVersions} END`,
            extractorVersion: values.extractorVersion,
            toolVersions: values.toolVersions,
            // A NEW digest moves the stored commit to `previous_commit_sha` and takes the one this review states (none = unknown).
            // The SAME digest again keeps the commit already stored and only FILLS one that is missing (COALESCE) — unlike `measured`
            // above, which a same-digest write REPLACES (unstated = unknown). Why the difference: `measured` is carried INSIDE every
            // pack's scope, so each pack restates it truthfully; the commit rides beside the pack and a later pack of the same review
            // (a live-edit delta, a retried or multi-part send) may carry none, or one from a different moment. Replacing would let
            // such a pack erase a known commit or overwrite it with a commit the digest was not reviewed at.
            // (A client now sends the commit RECORDED at review completion, so a later pack repeats it; this keeps the rule safe
            // against an older client too.)
            previousCommitSha: sql`CASE WHEN ${isNewDigest} THEN ${knowledgeScopes.commitSha} ELSE ${knowledgeScopes.previousCommitSha} END`,
            commitSha: sql`CASE WHEN ${isNewDigest} THEN excluded.commit_sha ELSE COALESCE(${knowledgeScopes.commitSha}, excluded.commit_sha) END`,
          } : {}),
          ...(scope.lastReviewedAt ? { lastReviewedAt: values.lastReviewedAt } : {}),
        },
      });
    },

    async deleteScope(rootId) {
      const rows = await db.delete(knowledgeScopes)
        .where(scoped(knowledgeScopes, tenantId, eq(knowledgeScopes.rootId, rootId)))
        .returning({ id: knowledgeScopes.id });
      return rows.length > 0;
    },
  };
}
