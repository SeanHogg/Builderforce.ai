/**
 * The Daily AI Brief staging repository: pending candidates, the per-source read log and the per-item source pairs
 * (migration 1379), plus the item read the dedupe step needs (recent titles). Implements `BriefStagingRepository`.
 * The day lease lives beside it in `briefDayLeaseRepository.ts`. Global platform working state, nothing tenant-scoped.
 */
import { asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type {
  BriefStagingRepository,
  Candidate,
  RecentItemRef,
  SourceRunRecord,
} from '../../application/aiBrief/briefPorts';
import type { Db } from '../database/connection';
import { aiBriefCandidates, aiBriefItems, aiBriefSourceRuns } from '../database/schema';

/** Rows of a raw `db.execute` result (the neon driver wraps them in `{ rows }`). */
export function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return ((result as { rows?: T[] } | null)?.rows ?? []) as T[];
}

export class BriefStagingDbRepository implements BriefStagingRepository {
  constructor(private readonly db: Db) {}

  async sourceRunsForDate(date: string): Promise<SourceRunRecord[]> {
    // The primary key is (run_date, source_key), so this is a prefix lookup on it.
    const rows = await this.db.select().from(aiBriefSourceRuns).where(eq(aiBriefSourceRuns.runDate, date));
    return rows.map((row) => ({
      sourceKey: row.sourceKey,
      runDate: row.runDate,
      status: row.status === 'failed' ? 'failed' : 'ok',
      items: row.items,
      attempts: row.attempts,
      error: row.error,
      fetchedAt: row.fetchedAt.toISOString(),
    }));
  }

  async recordSourceRuns(runs: SourceRunRecord[], at: Date): Promise<void> {
    if (runs.length === 0) return;
    await this.db
      .insert(aiBriefSourceRuns)
      .values(runs.map((run) => ({
        sourceKey: run.sourceKey,
        runDate: run.runDate,
        status: run.status,
        items: run.items,
        attempts: run.attempts,
        error: run.error,
        fetchedAt: at,
      })))
      .onConflictDoUpdate({
        target: [aiBriefSourceRuns.runDate, aiBriefSourceRuns.sourceKey],
        set: {
          status: sql`excluded.status`,
          items: sql`excluded.items`,
          attempts: sql`excluded.attempts`,
          error: sql`excluded.error`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
  }

  async upsertCandidates(candidates: Candidate[], at: Date): Promise<number> {
    if (candidates.length === 0) return 0;
    const rows = await this.db
      .insert(aiBriefCandidates)
      .values(candidates.map((candidate) => ({
        fingerprint: candidate.fingerprint,
        sourceKey: candidate.sourceKey,
        url: candidate.url,
        title: candidate.title,
        publishedAt: candidate.publishedAt ? new Date(candidate.publishedAt) : null,
        summary: candidate.summary,
        collectedAt: at,
        alsoFrom: candidate.alsoFrom ?? [],
      })))
      .onConflictDoUpdate({
        target: aiBriefCandidates.fingerprint,
        // Already pending (another source reported the same URL earlier): keep the row, merge the new
        // sighting's source (and its own co-reporters) into `also_from`, never the row's own source.
        set: {
          alsoFrom: sql`ARRAY(SELECT DISTINCT s FROM unnest(${aiBriefCandidates.alsoFrom} || excluded.also_from || ARRAY[excluded.source_key]) AS s WHERE s <> ${aiBriefCandidates.sourceKey} ORDER BY s)`,
        },
      })
      // xmax = 0 is true only for a row this statement INSERTED (an updated row carries the updater's xid).
      .returning({ inserted: sql<boolean>`(xmax = 0)` });
    return rows.filter((row) => row.inserted).length;
  }

  async pendingCandidates(limit: number): Promise<Candidate[]> {
    const rows = await this.db
      .select()
      .from(aiBriefCandidates)
      .orderBy(asc(aiBriefCandidates.collectedAt), asc(aiBriefCandidates.fingerprint))
      .limit(limit);
    return rows.map((row) => ({
      fingerprint: row.fingerprint,
      sourceKey: row.sourceKey,
      url: row.url,
      title: row.title,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      summary: row.summary,
      ...(row.alsoFrom.length > 0 ? { alsoFrom: row.alsoFrom } : {}),
    }));
  }

  async deleteCandidates(fingerprints: string[]): Promise<void> {
    if (fingerprints.length === 0) return;
    await this.db.delete(aiBriefCandidates).where(inArray(aiBriefCandidates.fingerprint, fingerprints));
  }

  async recentItems(since: Date, limit: number): Promise<RecentItemRef[]> {
    return this.db
      .select({ id: aiBriefItems.id, sourceKey: aiBriefItems.sourceKey, title: aiBriefItems.title })
      .from(aiBriefItems)
      .where(gte(aiBriefItems.discoveredAt, since))
      .orderBy(desc(aiBriefItems.discoveredAt), desc(aiBriefItems.id))
      .limit(limit);
  }

  async itemsByFingerprint(fingerprints: string[]): Promise<Array<{ id: string; fingerprint: string; sourceKey: string }>> {
    if (fingerprints.length === 0) return [];
    return this.db
      .select({ id: aiBriefItems.id, fingerprint: aiBriefItems.fingerprint, sourceKey: aiBriefItems.sourceKey })
      .from(aiBriefItems)
      .where(inArray(aiBriefItems.fingerprint, fingerprints));
  }

  /**
   * ONE statement: insert the pairs (a repeat is skipped by the primary key), then lift novelty and score by the
   * number of NEW pairs on items inside the issue window. `score = relevance*2 + novelty + maturity + evidence`
   * (`scoreItem`), so a +n novelty (capped at 5) is exactly the same +n on the score; the SET expressions read the
   * row's OLD values, which is what makes the capped delta right.
   */
  async corroborate(
    pairs: ReadonlyArray<{ itemId: string; sourceKey: string }>,
    since: Date,
  ): Promise<{ added: number; rescored: number }> {
    if (pairs.length === 0) return { added: 0, rescored: 0 };
    const values = sql.join(pairs.map((pair) => sql`(${pair.itemId}::uuid, ${pair.sourceKey})`), sql`, `);
    const result = await this.db.execute(sql`
      WITH added AS (
        INSERT INTO ai_brief_item_sources (item_id, source_key)
        VALUES ${values}
        ON CONFLICT (item_id, source_key) DO NOTHING
        RETURNING item_id
      ), bumped AS (
        UPDATE ai_brief_items AS item
        SET novelty = least(5, item.novelty + fresh.n),
            score = item.score + (least(5, item.novelty + fresh.n) - item.novelty)
        FROM (SELECT item_id, count(*)::int AS n FROM added GROUP BY item_id) AS fresh
        WHERE item.id = fresh.item_id AND item.discovered_at >= ${since.toISOString()}::timestamptz
        RETURNING item.id
      )
      SELECT (SELECT count(*) FROM added)::int AS added, (SELECT count(*) FROM bumped)::int AS rescored
    `);
    const row = rowsOf<{ added: number; rescored: number }>(result)[0];
    return { added: Number(row?.added ?? 0), rescored: Number(row?.rescored ?? 0) };
  }
}
