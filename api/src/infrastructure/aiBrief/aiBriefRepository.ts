/**
 * The Daily AI Brief repository: every query against the five `ai_brief_*` tables (migration 1375).
 * Implements the `AiBriefRepository` port the use cases depend on.
 *
 * Global platform content: nothing here is tenant-scoped (adjudicated in
 * `scripts/adjudications/tenant-column.mjs`). Reads only ever serve PUBLISHED issues.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';
import type { EvidenceLevel, MaturityLevel, RadarCategory } from '@builderforce/ai-brief-contract';
import type {
  AiBriefRepository,
  AssessedItem,
  IssueRecommendationRecord,
  IssueRecord,
  IssueSummaryRecord,
  LibrarySearch,
  NewIssue,
  StoredItem,
} from '../../application/aiBrief/briefPorts';
import { inTransaction, type Db } from '../database/connection';
import {
  aiBriefIssueItems,
  aiBriefIssues,
  aiBriefItems,
  aiBriefRecommendationItems,
  aiBriefRecommendations,
} from '../database/schema';

type ItemRow = typeof aiBriefItems.$inferSelect;

const TOP_CATEGORIES = 3;

function toStored(row: ItemRow): StoredItem {
  return {
    id: row.id,
    sourceKey: row.sourceKey,
    fingerprint: row.fingerprint,
    url: row.url,
    title: row.title,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    discoveredAt: row.discoveredAt.toISOString(),
    // Written only by `insertItems` from validated values; the columns are plain text.
    category: row.category as RadarCategory,
    summary: row.summary,
    whyItMatters: row.whyItMatters,
    evidence: row.evidence as EvidenceLevel,
    maturity: row.maturity as MaturityLevel,
    novelty: row.novelty,
    relevance: row.relevance,
    repoUrl: row.repoUrl,
    license: row.license,
    benchmark: row.benchmark,
    score: row.score,
  };
}

/** The library full-text expression; the same one `idx_ai_brief_items_fts` indexes. */
const ITEM_TSVECTOR = sql`to_tsvector('english', ${aiBriefItems.title} || ' ' || ${aiBriefItems.summary})`;

export class AiBriefDbRepository implements AiBriefRepository {
  constructor(private readonly db: Db) {}

  async existingFingerprints(fingerprints: string[]): Promise<Set<string>> {
    if (fingerprints.length === 0) return new Set();
    const rows = await this.db
      .select({ fingerprint: aiBriefItems.fingerprint })
      .from(aiBriefItems)
      .where(inArray(aiBriefItems.fingerprint, fingerprints));
    return new Set(rows.map((row) => row.fingerprint));
  }

  async insertItems(items: AssessedItem[]): Promise<StoredItem[]> {
    if (items.length === 0) return [];
    // `discoveredAt` is set here rather than by the column default: the library cursor is an ISO string
    // (millisecond precision) and a Postgres `now()` carries microseconds, which would make the keyset
    // comparison skip or repeat the boundary row.
    const discoveredAt = new Date();
    const rows = await this.db
      .insert(aiBriefItems)
      .values(
        items.map((item) => ({
          fingerprint: item.fingerprint,
          sourceKey: item.sourceKey,
          url: item.url,
          title: item.title,
          publishedAt: item.publishedAt ? new Date(item.publishedAt) : null,
          discoveredAt,
          category: item.category,
          summary: item.summary,
          whyItMatters: item.whyItMatters,
          evidence: item.evidence,
          maturity: item.maturity,
          novelty: item.novelty,
          relevance: item.relevance,
          repoUrl: item.repoUrl,
          license: item.license,
          benchmark: item.benchmark,
          score: item.score,
        })),
      )
      .onConflictDoNothing({ target: aiBriefItems.fingerprint })
      .returning();
    return rows.map(toStored);
  }

  async itemsDiscoveredSince(since: Date, limit: number): Promise<StoredItem[]> {
    const rows = await this.db
      .select()
      .from(aiBriefItems)
      .where(gte(aiBriefItems.discoveredAt, since))
      .orderBy(desc(aiBriefItems.discoveredAt), desc(aiBriefItems.id))
      .limit(limit);
    return rows.map(toStored);
  }

  async isIssuePublished(date: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: aiBriefIssues.id })
      .from(aiBriefIssues)
      .where(and(eq(aiBriefIssues.issueDate, date), isNotNull(aiBriefIssues.publishedAt)))
      .limit(1);
    return Boolean(row);
  }

  async publishIssue(issue: NewIssue, publishedAt: Date): Promise<void> {
    await inTransaction(this.db, async (tx) => {
      // A row for the date that is already published wins (a concurrent run): the guard makes the upsert
      // touch only an unpublished draft, and no row back means there is nothing left to write.
      const [row] = await tx
        .insert(aiBriefIssues)
        .values({ issueDate: issue.date, headline: issue.headline, summary: issue.summary, publishedAt })
        .onConflictDoUpdate({
          target: aiBriefIssues.issueDate,
          set: { headline: issue.headline, summary: issue.summary, publishedAt },
          setWhere: isNull(aiBriefIssues.publishedAt),
        })
        .returning({ id: aiBriefIssues.id });
      if (!row) return;

      // A re-composed draft replaces its links; recommendation items go with their recommendations (cascade).
      await tx.delete(aiBriefIssueItems).where(eq(aiBriefIssueItems.issueId, row.id));
      await tx.delete(aiBriefRecommendations).where(eq(aiBriefRecommendations.issueId, row.id));

      if (issue.items.length > 0) {
        await tx.insert(aiBriefIssueItems).values(issue.items.map((link) => ({ issueId: row.id, itemId: link.itemId, rank: link.rank })));
      }
      for (const rec of issue.recommendations) {
        const [created] = await tx
          .insert(aiBriefRecommendations)
          .values({ issueId: row.id, rank: rec.rank, title: rec.title, rationale: rec.rationale })
          .returning({ id: aiBriefRecommendations.id });
        if (created && rec.itemIds.length > 0) {
          await tx.insert(aiBriefRecommendationItems).values(rec.itemIds.map((itemId) => ({ recommendationId: created.id, itemId })));
        }
      }
    });
  }

  async publishedIssueByDate(date: string): Promise<IssueRecord | null> {
    const [issue] = await this.db
      .select()
      .from(aiBriefIssues)
      .where(and(eq(aiBriefIssues.issueDate, date), isNotNull(aiBriefIssues.publishedAt)))
      .limit(1);
    return issue ? this.hydrate(issue) : null;
  }

  async latestPublishedIssue(): Promise<IssueRecord | null> {
    const [issue] = await this.db
      .select()
      .from(aiBriefIssues)
      .where(isNotNull(aiBriefIssues.publishedAt))
      .orderBy(desc(aiBriefIssues.issueDate))
      .limit(1);
    return issue ? this.hydrate(issue) : null;
  }

  async listPublishedIssues(beforeDate: string | null, limit: number): Promise<IssueSummaryRecord[]> {
    const conditions: SQL[] = [isNotNull(aiBriefIssues.publishedAt)];
    if (beforeDate) conditions.push(lt(aiBriefIssues.issueDate, beforeDate));
    const issues = await this.db
      .select()
      .from(aiBriefIssues)
      .where(and(...conditions))
      .orderBy(desc(aiBriefIssues.issueDate))
      .limit(limit);
    if (issues.length === 0) return [];

    const counts = await this.db
      .select({
        issueId: aiBriefIssueItems.issueId,
        category: aiBriefItems.category,
        n: sql<number>`count(*)::int`,
      })
      .from(aiBriefIssueItems)
      .innerJoin(aiBriefItems, eq(aiBriefIssueItems.itemId, aiBriefItems.id))
      .where(inArray(aiBriefIssueItems.issueId, issues.map((issue) => issue.id)))
      .groupBy(aiBriefIssueItems.issueId, aiBriefItems.category);

    return issues.map((issue) => {
      const mine = counts.filter((row) => row.issueId === issue.id);
      return {
        date: issue.issueDate,
        headline: issue.headline,
        summary: issue.summary,
        itemCount: mine.reduce((total, row) => total + row.n, 0),
        topCategories: [...mine]
          .sort((a, b) => b.n - a.n || a.category.localeCompare(b.category))
          .slice(0, TOP_CATEGORIES)
          .map((row) => row.category as RadarCategory),
      };
    });
  }

  async searchLibrary(search: LibrarySearch): Promise<StoredItem[]> {
    const conditions: SQL[] = [];
    if (search.category) conditions.push(eq(aiBriefItems.category, search.category));
    if (search.q) conditions.push(sql`${ITEM_TSVECTOR} @@ websearch_to_tsquery('english', ${search.q})`);
    if (search.after) {
      conditions.push(
        sql`(${aiBriefItems.discoveredAt}, ${aiBriefItems.id}) < (${search.after.discoveredAt}::timestamptz, ${search.after.id}::uuid)`,
      );
    }
    const rows = await this.db
      .select()
      .from(aiBriefItems)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(aiBriefItems.discoveredAt), desc(aiBriefItems.id))
      .limit(search.limit);
    return rows.map(toStored);
  }

  async markIssueEmailed(issueId: string, at: Date): Promise<void> {
    await this.db.update(aiBriefIssues).set({ emailedAt: at }).where(eq(aiBriefIssues.id, issueId));
  }

  /** An issue row plus its ranked items and its recommendations (with the items each cites). */
  private async hydrate(issue: typeof aiBriefIssues.$inferSelect): Promise<IssueRecord> {
    const [linked, recs] = await Promise.all([
      this.db
        .select({ item: aiBriefItems })
        .from(aiBriefIssueItems)
        .innerJoin(aiBriefItems, eq(aiBriefIssueItems.itemId, aiBriefItems.id))
        .where(eq(aiBriefIssueItems.issueId, issue.id))
        .orderBy(asc(aiBriefIssueItems.rank)),
      this.db
        .select()
        .from(aiBriefRecommendations)
        .where(eq(aiBriefRecommendations.issueId, issue.id))
        .orderBy(asc(aiBriefRecommendations.rank)),
    ]);

    const cited =
      recs.length > 0
        ? await this.db
            .select()
            .from(aiBriefRecommendationItems)
            .where(inArray(aiBriefRecommendationItems.recommendationId, recs.map((rec) => rec.id)))
        : [];

    const recommendations: IssueRecommendationRecord[] = recs.map((rec) => ({
      rank: rec.rank,
      title: rec.title,
      rationale: rec.rationale,
      itemIds: cited.filter((link) => link.recommendationId === rec.id).map((link) => link.itemId),
    }));

    return {
      id: issue.id,
      date: issue.issueDate,
      headline: issue.headline,
      summary: issue.summary,
      publishedAt: issue.publishedAt ? issue.publishedAt.toISOString() : null,
      emailedAt: issue.emailedAt ? issue.emailedAt.toISOString() : null,
      items: linked.map((row) => toStored(row.item)),
      recommendations,
    };
  }
}
