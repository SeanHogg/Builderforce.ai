import { beforeEach, describe, expect, it, vi } from 'vitest';

// A counting tokenizer: the CPU rule is that each reference title is tokenized ONCE per assess stage.
const memory = vi.hoisted(() => ({ tokenize: vi.fn() }));
vi.mock('@seanhogg/builderforce-memory', async (orig) => {
  const actual = await orig<typeof import('@seanhogg/builderforce-memory')>();
  memory.tokenize.mockImplementation(actual.tokenize);
  return { ...actual, tokenize: memory.tokenize };
});

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import type { Candidate } from './briefPorts';
import { ASSESS_REFERENCE_DAYS, RECENT_ITEM_LIMIT, assessStage } from './assessStage';
import { FakeBriefRepo, storedItem } from './briefRepoFake.testUtil';
import { FakeStagingRepo } from './briefStagingFake.testUtil';

const NOW = new Date('2026-12-05T10:00:00Z');

let repo: FakeBriefRepo;
let staging: FakeStagingRepo;

const candidate = (n: number, over: Partial<Candidate> = {}): Candidate => ({
  fingerprint: `cand-${n}`,
  sourceKey: 'hf-blog',
  url: `https://example.test/c${n}`,
  title: `Pending distinct topic ${n} gamma${n} delta${n}`,
  publishedAt: '2026-12-05T05:00:00.000Z',
  summary: 'An autonomous agent runtime.',
  ...over,
});

const addLibraryItem = (n: number, title: string, sourceKey = 'metr', discoveredAt = '2026-12-05T08:00:00.000Z') => {
  repo.items.push(storedItem(n, { title, sourceKey, discoveredAt, novelty: 2, score: 10, corroborations: 0 }));
  repo.itemSources.set(`item-${String(n).padStart(4, '0')}`, new Set([sourceKey]));
};

beforeEach(() => {
  vi.clearAllMocks();
  repo = new FakeBriefRepo();
  staging = new FakeStagingRepo(repo);
});

describe('assessStage CPU', () => {
  it('regression: tokenizes each reference title exactly ONCE (the token sets feed both the IDF frequencies and Jaccard)', async () => {
    for (let n = 1; n <= 20; n += 1) addLibraryItem(n, `Reference headline number ${n} omega${n} sigma${n}`);
    const pending = [candidate(1), candidate(2), candidate(3)];
    await assessStage({ repo, staging }, pending, NOW);

    for (let n = 1; n <= 20; n += 1) {
      const title = `Reference headline number ${n} omega${n} sigma${n}`;
      const calls = memory.tokenize.mock.calls.filter(([text]) => text === title).length;
      expect(calls, title).toBe(1);
    }
  });

  it('regression: reads a reference pool of the last 7 days, at most 300 titles', async () => {
    const recent = vi.spyOn(staging, 'recentItems');
    await assessStage({ repo, staging }, [candidate(1)], NOW);
    expect(ASSESS_REFERENCE_DAYS).toBe(7);
    expect(RECENT_ITEM_LIMIT).toBe(300);
    expect(recent).toHaveBeenCalledWith(new Date(NOW.getTime() - 7 * 86_400_000), 300);
  });

  it('does not see library titles older than the reference window', async () => {
    addLibraryItem(1, 'Pending distinct topic 1 gamma1 delta1', 'metr', '2026-11-20T08:00:00.000Z');
    const result = await assessStage({ repo, staging }, [candidate(1)], NOW);
    expect(result.assessed).toBe(1);
    expect(result.corroborated).toBe(0);
  });
});

describe('assessStage poison isolation', () => {
  it('regression: one candidate whose insert throws is reported and skipped; the rest of the batch is stored and ALL candidates leave staging', async () => {
    const { reportCaughtError } = await import('../observability/caughtErrorReporter');
    const good = [candidate(1), candidate(2)];
    const poison = candidate(3, { title: 'Poison distinct topic omega3 sigma3 kappa3' });
    staging.candidates = [...good, poison];
    const insert = repo.insertItems.bind(repo);
    repo.insertItems = async (items) => {
      if (items.some((item) => item.fingerprint === 'cand-3')) throw new Error('invalid byte sequence for encoding');
      return insert(items);
    };

    const result = await assessStage({ repo, staging }, [...good, poison], NOW);

    expect(result.assessed).toBe(2);
    expect(repo.items.map((item) => item.fingerprint).sort()).toEqual(['cand-1', 'cand-2']);
    expect(staging.candidates).toHaveLength(0);
    expect(reportCaughtError).toHaveBeenCalled();
  });

  it('regression: a failing corroboration write is reported and does not stop the batch', async () => {
    addLibraryItem(1, 'Google releases Gemma 4 open model family');
    staging.candidates = [candidate(2, { title: 'Google releases Gemma 4 open model family!' })];
    staging.corroborate = async () => { throw new Error('db hiccup'); };
    const result = await assessStage({ repo, staging }, [...staging.candidates], NOW);
    expect(result).toMatchObject({ assessed: 0, corroborated: 0 });
    expect(staging.candidates).toHaveLength(0);
  });

  it('regression: a pair for the twin\'s OWN source is never written (a pre-1379 item would read it as a new sighting)', async () => {
    addLibraryItem(1, 'Google releases Gemma 4 open model family', 'metr');
    repo.itemSources.delete('item-0001');
    await assessStage({ repo, staging }, [candidate(2, { title: 'Google releases Gemma 4 open model family!', sourceKey: 'hf-blog', alsoFrom: ['metr'] })], NOW);
    expect(staging.corroborateCalls[0]).toEqual([{ itemId: 'item-0001', sourceKey: 'hf-blog' }]);
  });
});

describe('assessStage corroboration pairs', () => {
  it('stores a fresh candidate with its own source as the first pair and deletes it from staging', async () => {
    staging.candidates = [candidate(1)];
    const result = await assessStage({ repo, staging }, [candidate(1)], NOW);
    expect(result).toEqual({ assessed: 1, corroborated: 0, repeats: 0 });
    expect([...repo.itemSources.values()][0]).toEqual(new Set(['hf-blog']));
    expect(staging.candidates).toHaveLength(0);
  });

  it('regression: a near-duplicate from ANOTHER source adds that source as a pair of the library item and lifts novelty once', async () => {
    addLibraryItem(1, 'Google releases Gemma 4 open model family');
    const twin = candidate(2, { title: 'Google releases Gemma 4 open model family!', sourceKey: 'hf-blog' });
    const result = await assessStage({ repo, staging }, [twin], NOW);

    expect(result).toMatchObject({ assessed: 0, corroborated: 1 });
    expect(repo.items).toHaveLength(1);
    expect(repo.itemSources.get('item-0001')).toEqual(new Set(['metr', 'hf-blog']));
    expect(repo.items[0]).toMatchObject({ corroborations: 1, novelty: 3, score: 11 });
  });

  it('regression: a repeat corroboration from the SAME source does nothing (no second bump, no new pair)', async () => {
    addLibraryItem(1, 'Google releases Gemma 4 open model family');
    await assessStage({ repo, staging }, [candidate(2, { title: 'Google releases Gemma 4 open model family!' })], NOW);
    const again = await assessStage({ repo, staging }, [candidate(3, { title: 'Google releases the Gemma 4 open model family' })], NOW);

    expect(again.corroborated).toBe(0);
    expect(repo.itemSources.get('item-0001')).toEqual(new Set(['metr', 'hf-blog']));
    expect(repo.items[0]).toMatchObject({ corroborations: 1, novelty: 3, score: 11 });
  });

  it('regression: a second NEW source bumps novelty again, capped at 5', async () => {
    addLibraryItem(1, 'Google releases Gemma 4 open model family');
    repo.items[0]!.novelty = 4;
    repo.items[0]!.score = 12;
    await assessStage({ repo, staging }, [candidate(2, { title: 'Google releases Gemma 4 open model family!', sourceKey: 'a' })], NOW);
    await assessStage({ repo, staging }, [candidate(3, { title: 'Google releases Gemma 4 open model family?', sourceKey: 'b' })], NOW);
    expect(repo.items[0]).toMatchObject({ corroborations: 2, novelty: 5, score: 13 });
  });

  it('a near-duplicate from the same source as the stored item is only a repeat', async () => {
    addLibraryItem(1, 'Google releases Gemma 4 open model family');
    const result = await assessStage({ repo, staging }, [candidate(2, { title: 'Google releases Gemma 4 open model family!', sourceKey: 'metr' })], NOW);
    expect(result).toMatchObject({ assessed: 0, corroborated: 0, repeats: 1 });
    expect(repo.itemSources.get('item-0001')).toEqual(new Set(['metr']));
  });

  it('two candidates of the same story in one stage become ONE item with both sources, scored with the corroboration', async () => {
    const first = candidate(1, { title: 'Google releases Gemma 4 open model family', sourceKey: 'a' });
    const second = candidate(2, { title: 'Google releases Gemma 4 open model family!', sourceKey: 'b' });
    const result = await assessStage({ repo, staging }, [first, second], NOW);
    expect(result.assessed).toBe(1);
    expect(repo.items[0]!.corroborations).toBe(1);
    expect([...repo.itemSources.values()][0]).toEqual(new Set(['a', 'b']));
  });

  it('regression: the sources a candidate was ALSO reported by (same URL) become pairs of the new item', async () => {
    await assessStage({ repo, staging }, [candidate(1, { sourceKey: 'a', alsoFrom: ['b', 'c'] })], NOW);
    expect(repo.items[0]!.corroborations).toBe(2);
    expect([...repo.itemSources.values()][0]).toEqual(new Set(['a', 'b', 'c']));
  });
});
