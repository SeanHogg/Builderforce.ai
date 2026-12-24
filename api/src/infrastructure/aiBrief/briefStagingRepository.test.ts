import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Candidate, SourceRunRecord } from '../../application/aiBrief/briefPorts';
import { BriefDayLeaseDbRepository } from './briefDayLeaseRepository';
import { rowsOf } from '../database/resultRows';
import { BriefStagingDbRepository } from './briefStagingRepository';

const dialect = new PgDialect();
/** Render a drizzle SQL object (the `db.execute` argument) to its text and params. */
const render = (statement: unknown) => dialect.sqlToQuery(statement as never);
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

const stagingOver = (results: Array<unknown[] | Error>) => {
  const db = fakeDb(results);
  return { db, repo: new BriefStagingDbRepository(db as never) };
};
const leaseOver = (results: Array<unknown[] | Error>) => {
  const db = fakeDb(results);
  return { db, repo: new BriefDayLeaseDbRepository(db as never) };
};

const candidate = (n: number, extra: Partial<Candidate> = {}): Candidate => ({
  fingerprint: `fp${n}`, sourceKey: 'metr', url: `https://example.test/${n}`, title: `T${n}`,
  publishedAt: '2026-12-04T00:00:00.000Z', summary: 'S', ...extra,
});

const at = new Date('2026-12-05T09:00:00Z');

describe('rowsOf', () => {
  it('accepts a bare array, a { rows } wrapper and nothing', () => {
    expect(rowsOf([{ a: 1 }])).toEqual([{ a: 1 }]);
    expect(rowsOf({ rows: [{ a: 2 }] })).toEqual([{ a: 2 }]);
    expect(rowsOf(null)).toEqual([]);
    expect(rowsOf({})).toEqual([]);
  });
});

describe('BriefStagingDbRepository source runs', () => {
  it('regression: recordSourceRuns is ONE multi-row upsert keyed (run_date, source_key) that carries attempts', async () => {
    const { db, repo } = stagingOver([[]]);
    const runs: SourceRunRecord[] = [
      { sourceKey: 'a', runDate: '2026-12-05', status: 'failed', items: 0, attempts: 2, error: 'boom', fetchedAt: at.toISOString() },
      { sourceKey: 'b', runDate: '2026-12-05', status: 'ok', items: 4, attempts: 1, error: null, fetchedAt: at.toISOString() },
    ];
    await repo.recordSourceRuns(runs, at);

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.chain).toEqual(['values', 'onConflictDoUpdate']);
    const values = db.calls[0]!.payload as Array<Record<string, unknown>>;
    expect(values).toHaveLength(2);
    expect(values[0]).toMatchObject({ sourceKey: 'a', runDate: '2026-12-05', status: 'failed', attempts: 2, error: 'boom', fetchedAt: at });
  });

  it('recordSourceRuns with nothing issues no statement', async () => {
    const { db, repo } = stagingOver([]);
    await repo.recordSourceRuns([], at);
    expect(db.calls).toHaveLength(0);
  });

  it('sourceRunsForDate maps rows to records, status narrowed to ok | failed', async () => {
    const { repo } = stagingOver([[
      { sourceKey: 'a', runDate: '2026-12-05', status: 'failed', items: 0, attempts: 2, error: 'x', fetchedAt: at },
      { sourceKey: 'b', runDate: '2026-12-05', status: 'ok', items: 3, attempts: 1, error: null, fetchedAt: at },
    ]]);
    expect(await repo.sourceRunsForDate('2026-12-05')).toEqual([
      { sourceKey: 'a', runDate: '2026-12-05', status: 'failed', items: 0, attempts: 2, error: 'x', fetchedAt: at.toISOString() },
      { sourceKey: 'b', runDate: '2026-12-05', status: 'ok', items: 3, attempts: 1, error: null, fetchedAt: at.toISOString() },
    ]);
  });
});

describe('BriefStagingDbRepository candidates', () => {
  it('upsertCandidates stores EVERY candidate in one multi-row insert, merging also_from on a conflict', async () => {
    const { db, repo } = stagingOver([[{ inserted: true }, { inserted: false }, { inserted: true }]]);
    const written = await repo.upsertCandidates([candidate(1), candidate(2, { alsoFrom: ['hn'] }), candidate(3)], at);

    expect(written).toBe(2);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.chain).toEqual(['values', 'onConflictDoUpdate', 'returning']);
    const values = db.calls[0]!.payload as Array<Record<string, unknown>>;
    expect(values).toHaveLength(3);
    expect(values[0]).toMatchObject({ fingerprint: 'fp1', alsoFrom: [], collectedAt: at });
    expect(values[1]).toMatchObject({ alsoFrom: ['hn'] });
    expect(values[0]!.publishedAt).toBeInstanceOf(Date);
  });

  it('upsertCandidates with nothing to write issues no statement', async () => {
    const { db, repo } = stagingOver([]);
    expect(await repo.upsertCandidates([], at)).toBe(0);
    expect(db.calls).toHaveLength(0);
  });

  it('pendingCandidates reads oldest first, and surfaces also_from only when it is non-empty', async () => {
    const { db, repo } = stagingOver([[
      { fingerprint: 'fp1', sourceKey: 'metr', url: 'u1', title: 'T1', publishedAt: new Date('2026-12-04T00:00:00Z'), summary: 'S', alsoFrom: ['hn'] },
      { fingerprint: 'fp2', sourceKey: 'metr', url: 'u2', title: 'T2', publishedAt: null, summary: 'S', alsoFrom: [] },
    ]]);
    const pending = await repo.pendingCandidates(10);

    expect(db.calls[0]!.chain).toEqual(['from', 'orderBy', 'limit']);
    expect(db.calls[0]!.orderBy).toHaveLength(2);
    expect(pending[0]).toMatchObject({ fingerprint: 'fp1', alsoFrom: ['hn'], publishedAt: '2026-12-04T00:00:00.000Z' });
    expect(pending[1]).not.toHaveProperty('alsoFrom');
    expect(pending[1]!.publishedAt).toBeNull();
  });

  it('deleteCandidates deletes by fingerprint, and nothing for an empty list', async () => {
    const empty = stagingOver([]);
    await empty.repo.deleteCandidates([]);
    expect(empty.db.calls).toHaveLength(0);

    const { db, repo } = stagingOver([[]]);
    await repo.deleteCandidates(['fp1']);
    expect(db.calls[0]!.kind).toBe('delete');
  });

  it('itemsByFingerprint asks nothing for an empty list', async () => {
    const { db, repo } = stagingOver([]);
    expect(await repo.itemsByFingerprint([])).toEqual([]);
    expect(db.calls).toHaveLength(0);
  });
});

describe('BriefStagingDbRepository.corroborate (the pair insert)', () => {
  it('regression: ONE data-modifying statement inserts the pairs (skipping repeats) and bumps only items inside the window', async () => {
    const { db, repo } = stagingOver([{ rows: [{ added: 2, rescored: 1 }] } as never]);
    const result = await repo.corroborate(
      [{ itemId: 'i1', sourceKey: 'hn' }, { itemId: 'i2', sourceKey: 'arxiv' }],
      new Date('2026-11-28T00:00:00Z'),
    );

    expect(result).toEqual({ added: 2, rescored: 1 });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.kind).toBe('execute');
    const { sql: text, params } = render(db.calls[0]!.args[0]);
    const statement = flat(text);
    expect(statement).toContain('INSERT INTO ai_brief_item_sources (item_id, source_key)');
    expect(statement).toContain('ON CONFLICT (item_id, source_key) DO NOTHING');
    expect(statement).toContain('least(5, item.novelty + fresh.n)');
    expect(statement).toContain('item.discovered_at >=');
    expect(params).toEqual(expect.arrayContaining(['i1', 'hn', 'i2', 'arxiv', '2026-11-28T00:00:00.000Z']));
  });

  it('asks nothing for no pairs, and tolerates an empty result', async () => {
    const none = stagingOver([]);
    expect(await none.repo.corroborate([], at)).toEqual({ added: 0, rescored: 0 });
    expect(none.db.calls).toHaveLength(0);

    const { repo } = stagingOver([[]]);
    expect(await repo.corroborate([{ itemId: 'i', sourceKey: 's' }], at)).toEqual({ added: 0, rescored: 0 });
  });
});

describe('BriefDayLeaseDbRepository', () => {
  it('regression: claim is ONE conditional upsert refusing a done day, a live lease and an unelapsed backoff', async () => {
    const { db, repo } = leaseOver([{ rows: [{ run_date: '2026-12-05' }] } as never]);
    expect(await repo.claim('2026-12-05', 'owner-1')).toBe(true);

    expect(db.calls).toHaveLength(1);
    const { sql: text, params } = render(db.calls[0]!.args[0]);
    const statement = flat(text);
    expect(statement).toContain('INSERT INTO ai_brief_days');
    expect(statement).toContain('ON CONFLICT (run_date) DO UPDATE');
    expect(statement).toContain('ai_brief_days.done_at IS NULL');
    expect(statement).toContain('ai_brief_days.next_attempt_at IS NULL OR ai_brief_days.next_attempt_at <= now()');
    expect(statement).toContain('ai_brief_days.leased_until IS NULL OR ai_brief_days.leased_until < now()');
    expect(statement).toContain('RETURNING run_date');
    expect(params).toEqual(expect.arrayContaining(['2026-12-05', 'owner-1']));
  });

  it('claim is false when the conditional upsert returns no row (the loser skips)', async () => {
    expect(await leaseOver([{ rows: [] } as never]).repo.claim('2026-12-05', 'owner-2')).toBe(false);
    expect(await leaseOver([[]]).repo.claim('2026-12-05', 'owner-2')).toBe(false);
  });

  it('release after a failure clears the lease and advances the backoff from the OLD fail_count', async () => {
    const { db, repo } = leaseOver([[]]);
    await repo.release('2026-12-05', 'owner-1', { failed: true, done: false });

    expect(db.calls[0]!.kind).toBe('update');
    const set = db.calls[0]!.payload as Record<string, unknown>;
    expect(set).toMatchObject({ leasedUntil: null, leaseOwner: null });
    const backoff = flat(render(set.nextAttemptAt).sql);
    expect(backoff).toContain('now() + make_interval(mins => least(60, power(2, least(');
    expect(flat(render(set.failCount).sql)).toContain('+ 1');
    expect(set).not.toHaveProperty('doneAt');
  });

  it('release after success resets the failure count and backoff, and stamps done_at only for a finished day', async () => {
    const mid = leaseOver([[]]);
    await mid.repo.release('2026-12-05', 'owner-1', { failed: false, done: false });
    expect(mid.db.calls[0]!.payload).toMatchObject({ leasedUntil: null, leaseOwner: null, failCount: 0, nextAttemptAt: null });
    expect(mid.db.calls[0]!.payload).not.toHaveProperty('doneAt');

    const retryAt = new Date('2026-12-05T10:00:00Z');
    const waiting = leaseOver([[]]);
    await waiting.repo.release('2026-12-05', 'owner-1', { failed: false, done: false, retryAt });
    expect(waiting.db.calls[0]!.payload).toMatchObject({ failCount: 0, nextAttemptAt: retryAt });

    const done = leaseOver([[]]);
    await done.repo.release('2026-12-05', 'owner-1', { failed: false, done: true });
    expect(done.db.calls[0]!.payload).toHaveProperty('doneAt');
  });

  it('release only touches the row the owner holds (the where carries the owner)', async () => {
    const { db, repo } = leaseOver([[]]);
    await repo.release('2026-12-05', 'owner-1', { failed: false, done: true });
    expect(db.calls[0]!.where).toBeDefined();
  });
});
