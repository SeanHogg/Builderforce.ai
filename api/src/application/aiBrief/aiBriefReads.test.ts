import { beforeEach, describe, expect, it, vi } from 'vitest';

const cache = vi.hoisted(() => ({
  version: 'v1',
  keys: [] as string[],
  getCacheVersion: vi.fn(),
  getOrSetCached: vi.fn(),
}));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getCacheVersion: cache.getCacheVersion,
  getOrSetCached: cache.getOrSetCached,
}));

import {
  AI_BRIEF_VERSION_KEY,
  InvalidCursorError,
  createAiBriefReads,
  decodeIssueCursor,
  decodeLibraryCursor,
  encodeIssueCursor,
  encodeLibraryCursor,
} from './aiBriefReads';
import { FakeBriefRepo, storedItem } from './briefRepoFake.testUtil';

let repo: FakeBriefRepo;
const env = {} as never;
const reads = () => createAiBriefReads({ repo, env });

async function publish(date: string, headline = `Headline ${date}`, itemNumbers = [1]) {
  await repo.publishIssue(
    {
      date, headline, summary: 'S',
      items: itemNumbers.map((n, i) => ({ itemId: `item-${String(n).padStart(4, '0')}`, rank: i + 1 })),
      recommendations: [{ rank: 1, title: 'T', rationale: 'R', itemIds: [`item-${String(itemNumbers[0]).padStart(4, '0')}`] }],
    },
    new Date(`${date}T09:00:00Z`),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  cache.version = 'v1';
  cache.keys = [];
  cache.getCacheVersion.mockImplementation(async () => cache.version);
  cache.getOrSetCached.mockImplementation(async (_env: unknown, key: string, loader: () => Promise<unknown>) => {
    cache.keys.push(key);
    return loader();
  });
  repo = new FakeBriefRepo();
  repo.items.push(storedItem(1), storedItem(2, { category: 'ai-security', title: 'Prompt injection defences' }), storedItem(3));
});

describe('cursors', () => {
  it('round-trip, and are opaque base64url', () => {
    const issue = encodeIssueCursor('2026-12-04');
    expect(issue).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeIssueCursor(issue)).toBe('2026-12-04');

    const library = encodeLibraryCursor({ discoveredAt: '2026-12-04T06:00:00.000Z', id: 'item-0002' });
    expect(library).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeLibraryCursor(library)).toEqual({ discoveredAt: '2026-12-04T06:00:00.000Z', id: 'item-0002' });
  });

  it('reject junk with InvalidCursorError', () => {
    expect(() => decodeIssueCursor('%%%')).toThrow(InvalidCursorError);
    expect(() => decodeIssueCursor(encodeIssueCursor('not-a-date'))).toThrow(InvalidCursorError);
    expect(() => decodeLibraryCursor(encodeLibraryCursor({ discoveredAt: 'nope', id: 'x' }))).toThrow(InvalidCursorError);
    expect(() => decodeLibraryCursor('')).toThrow(InvalidCursorError);
  });
});

describe('issue reads', () => {
  it('latest and by-date map to the wire DTO with the source label from the registry', async () => {
    await publish('2026-12-03');
    await publish('2026-12-04');

    const latest = await reads().latest();
    expect(latest?.date).toBe('2026-12-04');
    expect(latest?.items[0]).toMatchObject({ sourceKey: 'metr', sourceLabel: 'METR', sourceGroup: 'models-benchmarks' });
    expect(latest?.recommendations[0]).toEqual({ rank: 1, title: 'T', rationale: 'R', itemIds: ['item-0001'] });

    expect((await reads().issueByDate('2026-12-03'))?.headline).toBe('Headline 2026-12-03');
    expect(await reads().issueByDate('2026-01-01')).toBeNull();
  });

  it('latest is null while nothing is published', async () => {
    expect(await reads().latest()).toBeNull();
  });

  it('pages the issue list newest first with an opaque cursor', async () => {
    for (const day of ['01', '02', '03', '04', '05']) await publish(`2026-12-${day}`);

    const first = await reads().issues({ limit: 2 });
    expect(first.issues.map((i) => i.date)).toEqual(['2026-12-05', '2026-12-04']);
    expect(first.nextCursor).not.toBeNull();

    const second = await reads().issues({ limit: 2, cursor: first.nextCursor! });
    expect(second.issues.map((i) => i.date)).toEqual(['2026-12-03', '2026-12-02']);

    const last = await reads().issues({ limit: 2, cursor: second.nextCursor! });
    expect(last.issues.map((i) => i.date)).toEqual(['2026-12-01']);
    expect(last.nextCursor).toBeNull();
  });

  it('clamps the issue limit to 30', async () => {
    for (let day = 1; day <= 31; day += 1) await publish(`2026-10-${String(day).padStart(2, '0')}`);
    const page = await reads().issues({ limit: 500 });
    expect(page.issues).toHaveLength(30);
    expect(page.nextCursor).not.toBeNull();
  });
});

describe('library reads', () => {
  beforeEach(() => {
    repo.items = [1, 2, 3, 4, 5].map((n) =>
      storedItem(n, {
        discoveredAt: `2026-12-04T0${n}:00:00.000Z`,
        category: n % 2 ? 'agentic-ai' : 'ai-security',
        title: n === 4 ? 'Prompt injection defences' : `Title ${n}`,
      }),
    );
  });

  it('pages newest first with a cursor that resumes exactly after the last row', async () => {
    const first = await reads().library({ limit: 2 });
    expect(first.items.map((i) => i.id)).toEqual(['item-0005', 'item-0004']);
    const second = await reads().library({ limit: 2, cursor: first.nextCursor! });
    expect(second.items.map((i) => i.id)).toEqual(['item-0003', 'item-0002']);
    const third = await reads().library({ limit: 2, cursor: second.nextCursor! });
    expect(third.items.map((i) => i.id)).toEqual(['item-0001']);
    expect(third.nextCursor).toBeNull();
  });

  it('filters by category and by search text', async () => {
    expect((await reads().library({ category: 'ai-security' })).items.map((i) => i.id)).toEqual(['item-0004', 'item-0002']);
    expect((await reads().library({ q: 'injection' })).items.map((i) => i.id)).toEqual(['item-0004']);
  });

  it('clamps the library limit to 50', async () => {
    repo.items = Array.from({ length: 60 }, (_, i) => storedItem(i + 1, { discoveredAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString() }));
    expect((await reads().library({ limit: 999 })).items).toHaveLength(50);
  });

  it('refuses a bad cursor', async () => {
    await expect(reads().library({ cursor: 'garbage!' })).rejects.toBeInstanceOf(InvalidCursorError);
    await expect(reads().issues({ cursor: 'garbage!' })).rejects.toBeInstanceOf(InvalidCursorError);
  });
});

describe('caching', () => {
  it('regression: every read is keyed under the ai-brief version token, so a publish orphans them', async () => {
    await publish('2026-12-04');
    await reads().latest();
    await reads().issueByDate('2026-12-04');
    await reads().issues({});
    await reads().library({ q: 'Agents Matter' });

    expect(cache.getCacheVersion).toHaveBeenCalledWith(env, AI_BRIEF_VERSION_KEY);
    expect(cache.keys).toHaveLength(4);
    expect(cache.keys.every((key) => key.startsWith('ai-brief:v1:'))).toBe(true);
    expect(cache.keys[3]).toContain(encodeURIComponent('agents matter'));

    cache.keys = [];
    cache.version = 'v2';
    await reads().latest();
    expect(cache.keys).toEqual(['ai-brief:v2:latest']);
  });
});
