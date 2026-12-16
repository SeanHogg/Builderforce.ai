/**
 * An in-memory `AiBriefRepository` for the Daily AI Brief use-case tests. It honours the port's contract
 * (fingerprint dedupe, newest-first keyset order, published-only reads) so the use cases are exercised
 * against behaviour, not against canned arrays. The SQL implementation has its own tests.
 */
import type {
  AiBriefRepository,
  AssessedItem,
  IssueRecord,
  IssueSummaryRecord,
  LibrarySearch,
  NewIssue,
  StoredItem,
} from './briefPorts';
import { isTopicalCategory } from '@builderforce/ai-brief-contract';

export class FakeBriefRepo implements AiBriefRepository {
  items: StoredItem[] = [];
  /** The `ai_brief_item_sources` pairs: item id -> the sources that reported it (its own included). */
  itemSources = new Map<string, Set<string>>();
  issues = new Map<string, IssueRecord>();
  publishCalls = 0;
  /** What `insertItems` stamps as `discoveredAt`. */
  clock = () => new Date().toISOString();
  private seq = 0;

  async existingFingerprints(fingerprints: string[]): Promise<Set<string>> {
    const wanted = new Set(fingerprints);
    return new Set(this.items.filter((item) => wanted.has(item.fingerprint)).map((item) => item.fingerprint));
  }

  async insertItems(items: AssessedItem[]): Promise<StoredItem[]> {
    const written: StoredItem[] = [];
    for (const item of items) {
      if (this.items.some((existing) => existing.fingerprint === item.fingerprint)) continue;
      this.seq += 1;
      const { corroboratedBy, ...row } = item;
      const id = `item-${String(this.seq).padStart(4, '0')}`;
      const sources = new Set([item.sourceKey, ...(corroboratedBy ?? [])]);
      this.itemSources.set(id, sources);
      // The count is DERIVED from the pairs (sources - 1), as the SQL read does.
      const stored: StoredItem = { ...row, id, discoveredAt: this.clock(), corroborations: sources.size - 1 };
      this.items.push(stored);
      written.push(stored);
    }
    return written;
  }

  async itemsDiscoveredSince(since: Date, limit: number): Promise<StoredItem[]> {
    return this.items
      .filter((item) => Date.parse(item.discoveredAt) >= since.getTime())
      .sort((a, b) => Date.parse(b.discoveredAt) - Date.parse(a.discoveredAt))
      .slice(0, limit);
  }

  async issueState(date: string): Promise<{ published: boolean; emailed: boolean }> {
    const issue = this.issues.get(date);
    return { published: Boolean(issue?.publishedAt), emailed: Boolean(issue?.emailedAt) };
  }

  async publishIssue(issue: NewIssue, publishedAt: Date): Promise<void> {
    this.publishCalls += 1;
    const byId = new Map(this.items.map((item) => [item.id, item]));
    this.issues.set(issue.date, {
      id: `issue-${issue.date}`,
      date: issue.date,
      headline: issue.headline,
      summary: issue.summary,
      publishedAt: publishedAt.toISOString(),
      emailedAt: null,
      items: issue.items.map((link) => byId.get(link.itemId)!).filter(Boolean),
      recommendations: issue.recommendations,
    });
  }

  async publishedIssueByDate(date: string): Promise<IssueRecord | null> {
    const issue = this.issues.get(date);
    return issue?.publishedAt ? issue : null;
  }

  async latestPublishedIssue(): Promise<IssueRecord | null> {
    const dates = [...this.issues.values()].filter((issue) => issue.publishedAt).map((issue) => issue.date).sort().reverse();
    return dates[0] ? this.issues.get(dates[0])! : null;
  }

  async listPublishedIssues(beforeDate: string | null, limit: number): Promise<IssueSummaryRecord[]> {
    return [...this.issues.values()]
      .filter((issue) => issue.publishedAt && (beforeDate === null || issue.date < beforeDate))
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, limit)
      .map((issue) => ({
        date: issue.date,
        headline: issue.headline,
        summary: issue.summary,
        itemCount: issue.items.length,
        // As the SQL read: the neutral fallback is never a top category.
        topCategories: [...new Set(issue.items.map((item) => item.category).filter(isTopicalCategory))].slice(0, 3),
      }));
  }

  async searchLibrary(search: LibrarySearch): Promise<StoredItem[]> {
    const q = search.q?.toLowerCase();
    return this.items
      .filter((item) => !search.category || item.category === search.category)
      .filter((item) => !q || `${item.title} ${item.summary}`.toLowerCase().includes(q))
      .sort((a, b) => Date.parse(b.discoveredAt) - Date.parse(a.discoveredAt) || (a.id < b.id ? 1 : -1))
      .filter((item) => {
        if (!search.after) return true;
        const at = Date.parse(item.discoveredAt);
        const afterAt = Date.parse(search.after.discoveredAt);
        return at < afterAt || (at === afterAt && item.id < search.after.id);
      })
      .slice(0, search.limit);
  }

  async markIssueEmailed(issueId: string, at: Date): Promise<void> {
    for (const issue of this.issues.values()) if (issue.id === issueId) issue.emailedAt = at.toISOString();
  }
}

/** A fully-populated stored item for a test, overridable per field. */
export function storedItem(n: number, overrides: Partial<StoredItem> = {}): StoredItem {
  return {
    id: `item-${String(n).padStart(4, '0')}`,
    sourceKey: 'metr',
    fingerprint: `fp${n}`,
    url: `https://example.test/${n}`,
    title: `Title ${n}`,
    publishedAt: null,
    discoveredAt: '2026-12-04T06:00:00.000Z',
    category: 'agentic-ai',
    summary: `Summary ${n}`,
    whyItMatters: 'Matters',
    evidence: 'claim',
    maturity: 'prototype',
    novelty: 3,
    relevance: 3,
    repoUrl: null,
    license: null,
    benchmark: null,
    score: 10,
    corroborations: 0,
    ...overrides,
  };
}
