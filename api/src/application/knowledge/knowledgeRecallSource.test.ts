/**
 * MEM-02 — the production knowledge source `memory_recall` reads: which roots it searches,
 * how a hit names its source and revision, that the canonical query does the searching, that
 * an open is served from the plan cache, and that one failing root does not sink the others.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { Env } from '../../env';
import type { KnowledgeScope } from './knowledgePorts';
import {
  MAX_RECALL_ROOTS, planRecallRoots, projectKnowledgeRecallSource, recallRevisionOf, recallSourceOf, searchRecallRoots,
  type RecallRootPlan, type ScoredRecallHit,
} from './knowledgeRecallSource';

const m = vi.hoisted(() => ({
  scopes: [] as unknown[],
  linked: null as null | { rootId: string; sha: () => Promise<string | null> },
  version: 'v1',
  search: vi.fn(),
  listScopes: vi.fn(),
  reported: [] as unknown[],
}));

vi.mock('./knowledgeComposition', () => ({
  knowledgePortsFor: (_env: unknown, _db: unknown, tenantId: number, projectId: number) => ({
    tenantId, projectId, index: {},
    graph: { tenantId, projectId, cacheEnv: undefined, version: async () => m.version, repo: { linked: async () => m.linked } },
  }),
}));
vi.mock('./listKnowledge', () => ({ listKnowledgeScopes: (...a: unknown[]) => m.listScopes(...a) }));
vi.mock('./knowledgeIndexPort', () => ({ searchKnowledgeGraph: (...a: unknown[]) => m.search(...a) }));
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (error: unknown) => { m.reported.push(error); },
}));

const scope = (rootId: string, over: Partial<KnowledgeScope> = {}): KnowledgeScope => ({ rootId, title: rootId, packs: [], ...over });

function graphOf(rootId: string, nodes: Array<{ ref: string; kind: string; label: string; stale?: boolean }>): KnowledgeGraph {
  return {
    scope: { rootId, packs: [], digest: 'graph-digest' },
    nodes: nodes.map((n) => ({ importance: 0.4, pack: 'docs', origin: 'extracted', ...n })),
    edges: [],
    findings: [],
    stats: { sources: nodes.length, nodes: nodes.length, edges: 0, stale: 0, truncated: false },
  } as unknown as KnowledgeGraph;
}

/** One root's search answer: the hits (id + score), the graph naming them, and the card texts. */
function found(rootId: string, hits: Array<{ id: string; score: number; kind?: string; stale?: boolean }>, digest = `idx-${rootId}`) {
  return {
    result: { hits: hits.map((h) => ({ id: h.id, score: h.score, tier: 'lexical' })), tiers: ['lexical'], digest },
    graph: graphOf(rootId, hits.map((h) => ({ ref: h.id, kind: h.kind ?? 'file', label: h.id, ...(h.stale ? { stale: true } : {}) }))),
    texts: async () => Object.fromEntries(hits.map((h) => [h.id, `${h.id} card text`])),
  };
}

const source = () => projectKnowledgeRecallSource({} as Env, {} as never, 3, 42);

beforeEach(() => {
  m.scopes = [];
  m.linked = null;
  m.version = 'v1';
  m.reported = [];
  m.search.mockReset();
  m.listScopes.mockReset();
  m.listScopes.mockImplementation(async () => m.scopes);
});

describe('planRecallRoots', () => {
  it('searches the linked repository first, then the most recently reviewed scopes, at most MAX_RECALL_ROOTS', () => {
    const scopes = Array.from({ length: 6 }, (_, i) => scope(`r${i}`, { lastReviewedAt: `2026-01-0${i + 1}T00:00:00Z`, lastDigest: `d${i}` }));
    const plans = planRecallRoots(scopes, { rootId: 'cloud:5:', headSha: 'abc' });
    expect(plans).toHaveLength(MAX_RECALL_ROOTS);
    expect(plans.map((p) => p.rootId)).toEqual(['cloud:5:', 'r5', 'r4', 'r3']);
  });

  it('marks the linked repository stale when its review ran at another commit than its head', () => {
    const [behind] = planRecallRoots([scope('cloud:5:', { commitSha: 'OLD', lastDigest: 'd' })], { rootId: 'cloud:5:', headSha: 'new' });
    expect(behind).toMatchObject({ rootId: 'cloud:5:', stale: true });
    const [current] = planRecallRoots([scope('cloud:5:', { commitSha: 'ABC' })], { rootId: 'cloud:5:', headSha: 'abc' });
    expect(current).toMatchObject({ stale: false, commitSha: 'abc' });
  });

  it('regression: a stale linked root reports the commit its nodes reflect (the reviewed one), not the head', () => {
    const [behind] = planRecallRoots([scope('cloud:5:', { commitSha: 'OLD', lastDigest: 'd' })], { rootId: 'cloud:5:', headSha: 'new' });
    expect(behind?.commitSha).toBe('OLD');
  });

  it('never calls a reviewed folder stale (there is no newer revision to compare with)', () => {
    expect(planRecallRoots([scope('local:a', { commitSha: 'x' })], null)).toEqual([
      { rootId: 'local:a', token: 'local:a:-:x', commitSha: 'x', stale: false },
    ]);
  });

  it('changes the token when the review digest or the head moves', () => {
    const a = planRecallRoots([scope('cloud:5:', { lastDigest: 'd1' })], { rootId: 'cloud:5:', headSha: 's1' })[0]?.token;
    const b = planRecallRoots([scope('cloud:5:', { lastDigest: 'd2' })], { rootId: 'cloud:5:', headSha: 's1' })[0]?.token;
    const c = planRecallRoots([scope('cloud:5:', { lastDigest: 'd1' })], { rootId: 'cloud:5:', headSha: 's2' })[0]?.token;
    expect(new Set([a, b, c]).size).toBe(3);
  });
});

describe('recallRevisionOf', () => {
  const roots = planRecallRoots([scope('docs', { lastDigest: 'd1' })], null);

  it('regression: a knowledge write that bumps only the version changes the revision', () => {
    expect(recallRevisionOf('v1', roots)).toMatch(/^[0-9a-f]{24}$/);
    expect(recallRevisionOf('v1', roots)).not.toBe(recallRevisionOf('v2', roots));
  });

  it('is empty when there is no root to search', () => {
    expect(recallRevisionOf('v1', [])).toBe('');
  });
});

describe('recallSourceOf', () => {
  it('names a section by its file, an entity or fact by its ref, and survives a root id ending in a colon', () => {
    expect(recallSourceOf('src:repo::docs/a.md#intro', 'repo')).toBe('docs/a.md');
    expect(recallSourceOf('src:cloud:5:::docs/a.md', 'cloud:5:')).toBe('docs/a.md');
    expect(recallSourceOf('ent:docs:billing', 'repo')).toBe('ent:docs:billing');
    expect(recallSourceOf('fact:deploy-window', 'repo')).toBe('fact:deploy-window');
  });
});

describe('searchRecallRoots', () => {
  const plan = (rootId: string): RecallRootPlan => ({ rootId, token: rootId, commitSha: null, stale: false });
  const scored = (rootId: string, ref: string, score: number): ScoredRecallHit => ({
    tenantId: 3, projectId: 42, rootId, ref, kind: 'file', text: ref, source: ref, revision: 'r', importance: 0.5,
    nodeStale: false, rootStale: false, score,
  });

  it('regression: merges hits across roots best-first by score before cutting to k', async () => {
    const byRoot: Record<string, ScoredRecallHit[]> = {
      first: [scored('first', 'weak-1', 0.2), scored('first', 'weak-2', 0.1)],
      second: [scored('second', 'strong', 0.9)],
    };
    const hits = await searchRecallRoots([plan('first'), plan('second')], async (p) => byRoot[p.rootId] ?? [], 2);
    expect(hits.map((h) => h.ref)).toEqual(['strong', 'weak-1']);
    expect(hits[0]).not.toHaveProperty('score');
  });

  it('regression: a failing root is reported and skipped; the other roots still answer', async () => {
    const hits = await searchRecallRoots([plan('broken'), plan('ok')], async (p) => {
      if (p.rootId === 'broken') throw new Error('index blob unreadable');
      return [scored('ok', 'a.md', 0.5)];
    }, 5);
    expect(hits.map((h) => h.ref)).toEqual(['a.md']);
    expect(m.reported).toHaveLength(1);
  });

  it('throws only when every root fails', async () => {
    await expect(searchRecallRoots([plan('a'), plan('b')], async () => { throw new Error('offline'); }, 5)).rejects.toThrow('offline');
    expect(await searchRecallRoots([], async () => [], 5)).toEqual([]);
  });
});

describe('projectKnowledgeRecallSource', () => {
  it('is empty with no revision when the project has no root', async () => {
    const snapshot = await source().open();
    expect(snapshot).toMatchObject({ roots: 0, revision: '' });
  });

  it('searches every planned root through the canonical query and stamps each hit with its owner, source, revision and card text', async () => {
    m.scopes = [scope('docs', { lastDigest: 'd1', lastReviewedAt: '2026-01-01T00:00:00Z' })];
    m.linked = { rootId: 'cloud:5:', sha: async () => 'head123' };
    m.search.mockImplementation(async (_deps: unknown, q: { rootId: string }) => {
      if (q.rootId === 'docs') return found('docs', [{ id: 'src:docs::guide.md#deploy', score: 0.4, kind: 'section' }]);
      const repo = found('cloud:5:', [{ id: 'src:cloud:5:::ops/run.md', score: 1, stale: true }]);
      // A hit whose node is not in the graph is dropped.
      repo.result.hits.push({ id: 'src:cloud:5:::gone.md', score: 0.5, tier: 'lexical' });
      return repo;
    });

    const snapshot = await source().open();
    expect(snapshot.roots).toBe(2);
    expect(snapshot.revision).toMatch(/^[0-9a-f]{24}$/);
    const hits = await snapshot.search('deploy window', 8);

    expect(m.search).toHaveBeenCalledTimes(2);
    expect(m.search.mock.calls.map((c) => (c[1] as { k: number }).k)).toEqual([8, 8]);
    // A stale node is passed on, marked, for the arm to refuse.
    expect(hits.map((h) => h.ref)).toEqual(['src:cloud:5:::ops/run.md', 'src:docs::guide.md#deploy']);
    expect(hits[0]).toMatchObject({ tenantId: 3, projectId: 42, rootId: 'cloud:5:', source: 'ops/run.md', revision: 'head123', nodeStale: true });
    expect(hits[1]).toMatchObject({ tenantId: 3, projectId: 42, rootId: 'docs', source: 'guide.md', revision: 'idx-docs', nodeStale: false });
    expect(hits[1]?.text).toBe('src:docs::guide.md#deploy card text');
  });

  it('regression: a warm open is served from the plan cache; a new knowledge version re-plans', async () => {
    m.scopes = [scope('docs', { lastDigest: 'd1' })];
    m.linked = { rootId: 'cloud:5:', sha: vi.fn(async () => 'head123') };

    const first = await source().open();
    const second = await source().open();
    expect(second.revision).toBe(first.revision);
    expect(m.listScopes).toHaveBeenCalledTimes(1);
    expect(m.linked.sha).toHaveBeenCalledTimes(1);

    m.version = 'v2';
    const third = await source().open();
    expect(m.listScopes).toHaveBeenCalledTimes(2);
    expect(third.revision).not.toBe(first.revision);
  });

  it('regression: a linked head that could not be read is reported and never cached', async () => {
    m.scopes = [scope('cloud:5:', { lastDigest: 'd1' })];
    const sha = vi.fn<() => Promise<string | null>>()
      .mockRejectedValueOnce(new Error('provider 502'))
      .mockResolvedValue('head123');
    m.linked = { rootId: 'cloud:5:', sha };

    const degraded = await source().open();
    expect(degraded.roots).toBe(1);
    expect(m.reported).toHaveLength(1);

    const healthy = await source().open();
    const again = await source().open();
    expect(sha).toHaveBeenCalledTimes(2);
    expect(healthy.revision).not.toBe(degraded.revision);
    expect(again.revision).toBe(healthy.revision);
  });
});
