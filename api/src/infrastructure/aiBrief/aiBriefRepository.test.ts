import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { AssessedItem } from '../../application/aiBrief/briefPorts';
import { AiBriefDbRepository } from './aiBriefRepository';

const repoOver = (results: Array<unknown[] | Error>) => {
  const db = fakeDb(results);
  return { db, repo: new AiBriefDbRepository(db as never) };
};

const itemRow = (n: number) => ({
  id: `item-${n}`,
  fingerprint: `fp${n}`,
  sourceKey: 'metr',
  url: `https://example.test/${n}`,
  title: `Title ${n}`,
  publishedAt: new Date('2026-12-03T00:00:00Z'),
  discoveredAt: new Date('2026-12-04T06:00:00Z'),
  category: 'agentic-ai',
  summary: 'S',
  whyItMatters: 'W',
  evidence: 'claim',
  maturity: 'beta',
  novelty: 3,
  relevance: 4,
  repoUrl: null,
  license: null,
  benchmark: null,
  score: 11,
  corroborations: 0,
});

const assessed = (n: number): AssessedItem => ({
  sourceKey: 'metr', fingerprint: `fp${n}`, url: `https://example.test/${n}`, title: `Title ${n}`,
  publishedAt: '2026-12-03T00:00:00.000Z', category: 'agentic-ai', summary: 'S', whyItMatters: 'W', evidence: 'claim',
  maturity: 'beta', novelty: 3, relevance: 4, repoUrl: null, license: null, benchmark: null, score: 11, corroborations: 0,
});

describe('AiBriefDbRepository', () => {
  it('existingFingerprints asks nothing for an empty list and returns the stored ones otherwise', async () => {
    const empty = repoOver([]);
    expect(await empty.repo.existingFingerprints([])).toEqual(new Set());
    expect(empty.db.calls).toHaveLength(0);

    const some = repoOver([[{ fingerprint: 'fp1' }]]);
    expect(await some.repo.existingFingerprints(['fp1', 'fp2'])).toEqual(new Set(['fp1']));
  });

  it('insertItems skips existing fingerprints in SQL and maps the rows back to wire shapes', async () => {
    const { db, repo } = repoOver([[itemRow(1)]]);
    const stored = await repo.insertItems([assessed(1), assessed(2)]);

    expect(db.calls[0]!.chain).toEqual(['values', 'onConflictDoNothing', 'returning']);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      id: 'item-1', publishedAt: '2026-12-03T00:00:00.000Z', discoveredAt: '2026-12-04T06:00:00.000Z', category: 'agentic-ai',
    });
    // One discoveredAt for the batch, set in code (millisecond precision for the cursor).
    const values = db.calls[0]!.payload as Array<{ discoveredAt: Date }>;
    expect(values[0]!.discoveredAt).toBeInstanceOf(Date);
    expect(values[0]!.discoveredAt).toBe(values[1]!.discoveredAt);
  });

  it('regression: insertItems writes one pair row per source of each STORED item (its own plus the corroborators), and derives the count', async () => {
    const { db, repo } = repoOver([[itemRow(1)], []]);
    const stored = await repo.insertItems([
      { ...assessed(1), corroboratedBy: ['hn', 'arxiv', 'metr'] },
      assessed(2),
    ]);

    // Item 2 conflicted on its fingerprint (not returned), so it gets NO pair rows.
    expect(db.calls.map((call) => call.kind)).toEqual(['insert', 'insert']);
    expect(db.calls[1]!.chain).toEqual(['values', 'onConflictDoNothing']);
    expect(db.calls[1]!.payload).toEqual([
      { itemId: 'item-1', sourceKey: 'metr' },
      { itemId: 'item-1', sourceKey: 'hn' },
      { itemId: 'item-1', sourceKey: 'arxiv' },
    ]);
    expect(stored[0]!.corroborations).toBe(2);
  });

  it('insertItems with no stored row issues no pair statement', async () => {
    const { db, repo } = repoOver([[]]);
    expect(await repo.insertItems([assessed(1)])).toEqual([]);
    expect(db.calls).toHaveLength(1);
  });

  it('the item pair rows never carry the removed corroborations column into the item insert', async () => {
    const { db, repo } = repoOver([[itemRow(1)], []]);
    await repo.insertItems([{ ...assessed(1), corroboratedBy: ['hn'] }]);
    const values = db.calls[0]!.payload as Array<Record<string, unknown>>;
    expect(values[0]).not.toHaveProperty('corroborations');
    expect(values[0]).not.toHaveProperty('corroboratedBy');
  });

  it('insertItems with nothing to write issues no statement', async () => {
    const { db, repo } = repoOver([]);
    expect(await repo.insertItems([])).toEqual([]);
    expect(db.calls).toHaveLength(0);
  });

  it('issueState reports published and emailed independently, and neither for a missing issue', async () => {
    const at = new Date('2026-12-04T09:00:00Z');
    expect(await repoOver([[{ publishedAt: at, emailedAt: null }]]).repo.issueState('2026-12-04')).toEqual({ published: true, emailed: false });
    expect(await repoOver([[{ publishedAt: at, emailedAt: at }]]).repo.issueState('2026-12-04')).toEqual({ published: true, emailed: true });
    expect(await repoOver([[{ publishedAt: null, emailedAt: null }]]).repo.issueState('2026-12-04')).toEqual({ published: false, emailed: false });
    expect(await repoOver([[]]).repo.issueState('2026-12-04')).toEqual({ published: false, emailed: false });
  });

  it('regression: every item read selects the DERIVED corroboration count instead of a stored column', async () => {
    const { db, repo } = repoOver([[itemRow(1)], [itemRow(1)]]);
    await repo.itemsDiscoveredSince(new Date(), 5);
    await repo.searchLibrary({ after: null, limit: 5 });
    for (const call of db.calls) {
      const selection = call.args[0] as Record<string, unknown>;
      expect(Object.keys(selection)).toContain('corroborations');
      expect(Object.keys(selection)).toContain('fingerprint');
    }
  });

  it('publishIssue writes the issue, links, recommendations and their citations in one transaction', async () => {
    const { db, repo } = repoOver([[{ id: 'issue-1' }], [], [], [], [{ id: 'rec-1' }], []]);
    await repo.publishIssue(
      {
        date: '2026-12-04', headline: 'H', summary: 'S',
        items: [{ itemId: 'item-1', rank: 1 }, { itemId: 'item-2', rank: 2 }],
        recommendations: [{ rank: 1, title: 'T', rationale: 'R', itemIds: ['item-1'] }],
      },
      new Date('2026-12-04T09:00:00Z'),
    );

    expect(db.calls.map((call) => call.kind)).toEqual(['insert', 'delete', 'delete', 'insert', 'insert', 'insert']);
    expect(db.calls[0]!.chain).toEqual(['values', 'onConflictDoUpdate', 'returning']);
    expect(db.calls[3]!.payload).toEqual([
      { issueId: 'issue-1', itemId: 'item-1', rank: 1 },
      { issueId: 'issue-1', itemId: 'item-2', rank: 2 },
    ]);
    expect(db.calls[5]!.payload).toEqual([{ recommendationId: 'rec-1', itemId: 'item-1' }]);
  });

  it('regression: publishIssue writes nothing more when the date is already published (the upsert returns no row)', async () => {
    const { db, repo } = repoOver([[]]);
    await repo.publishIssue(
      { date: '2026-12-04', headline: 'H', summary: 'S', items: [{ itemId: 'item-1', rank: 1 }], recommendations: [] },
      new Date(),
    );
    expect(db.calls).toHaveLength(1);
  });

  it('publishedIssueByDate hydrates items in rank order and recommendations with their cited ids', async () => {
    const issue = {
      id: 'issue-1', issueDate: '2026-12-04', headline: 'H', summary: 'S',
      publishedAt: new Date('2026-12-04T09:00:00Z'), emailedAt: null, createdAt: new Date(),
    };
    const { repo } = repoOver([
      [issue],
      [{ item: itemRow(2) }, { item: itemRow(1) }],
      [{ id: 'rec-1', issueId: 'issue-1', rank: 1, title: 'T', rationale: 'R' }],
      [{ recommendationId: 'rec-1', itemId: 'item-2' }],
    ]);
    const record = await repo.publishedIssueByDate('2026-12-04');
    expect(record?.items.map((i) => i.id)).toEqual(['item-2', 'item-1']);
    expect(record?.recommendations).toEqual([{ rank: 1, title: 'T', rationale: 'R', itemIds: ['item-2'] }]);
    expect(record?.publishedAt).toBe('2026-12-04T09:00:00.000Z');
    expect(record?.emailedAt).toBeNull();
  });

  it('publishedIssueByDate is null for an unknown or unpublished date', async () => {
    expect(await repoOver([[]]).repo.publishedIssueByDate('2026-12-04')).toBeNull();
  });

  it('listPublishedIssues derives the item count and the top categories from the links', async () => {
    const issues = [
      { id: 'a', issueDate: '2026-12-04', headline: 'H4', summary: 'S4', publishedAt: new Date() },
      { id: 'b', issueDate: '2026-12-03', headline: 'H3', summary: 'S3', publishedAt: new Date() },
    ];
    const { repo } = repoOver([
      issues,
      [
        { issueId: 'a', category: 'agentic-ai', n: 2 }, { issueId: 'a', category: 'ai-security', n: 3 },
        { issueId: 'a', category: 'benchmarks', n: 1 }, { issueId: 'a', category: 'ai-memory', n: 1 },
        { issueId: 'b', category: 'agi-si', n: 1 },
      ],
    ]);
    const list = await repo.listPublishedIssues(null, 10);
    expect(list[0]).toEqual({
      date: '2026-12-04', headline: 'H4', summary: 'S4', itemCount: 7, topCategories: ['ai-security', 'agentic-ai', 'ai-memory'],
    });
    expect(list[1]).toMatchObject({ itemCount: 1, topCategories: ['agi-si'] });
  });

  it('regression: listPublishedIssues never lists the neutral general category as a top category, but still counts its items', async () => {
    const issues = [{ id: 'a', issueDate: '2026-12-04', headline: 'H4', summary: 'S4', publishedAt: new Date() }];
    const { repo } = repoOver([
      issues,
      [{ issueId: 'a', category: 'general', n: 5 }, { issueId: 'a', category: 'agentic-ai', n: 2 }, { issueId: 'a', category: 'ai-memory', n: 1 }],
    ]);
    const [summary] = await repo.listPublishedIssues(null, 10);
    expect(summary).toMatchObject({ itemCount: 8, topCategories: ['agentic-ai', 'ai-memory'] });
  });

  it('searchLibrary orders newest first and maps rows', async () => {
    const { db, repo } = repoOver([[itemRow(2), itemRow(1)]]);
    const rows = await repo.searchLibrary({ q: 'agents', category: 'agentic-ai', after: { discoveredAt: '2026-12-05T00:00:00.000Z', id: 'x' }, limit: 5 });
    expect(rows.map((r) => r.id)).toEqual(['item-2', 'item-1']);
    expect(db.calls[0]!.chain).toEqual(['from', 'where', 'orderBy', 'limit']);
    expect(db.calls[0]!.orderBy).toHaveLength(2);
  });

  it('markIssueEmailed stamps emailed_at on that issue', async () => {
    const { db, repo } = repoOver([[]]);
    const at = new Date('2026-12-04T10:00:00Z');
    await repo.markIssueEmailed('issue-1', at);
    expect(db.calls[0]!.kind).toBe('update');
    expect(db.calls[0]!.payload).toEqual({ emailedAt: at });
  });
});
