/**
 * MEM-02 — the knowledge arm of governed recall: open at the boundary, filter before ranking,
 * one entry per source, an explicit state for every path. Unit tests over an injected
 * {@link KnowledgeRecallSource}; the production `recall()` runs over it with no R2 or database.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { visibleScopeChain, type MemoryScopeContext } from '../../domain/memory/memoryScope';
import { capturingDb } from '../../test/capturedWhere';
import type { KnowledgeRecallHit, KnowledgeRecallSource } from '../knowledge/knowledgeRecallSource';
import { recall } from './memoryService';
import type { RecallArmSource, RecalledRow } from './recallArms';
import {
  KNOWLEDGE_TEXT_MAX_CHARS, dedupeBySource, knowledgeCacheToken, loadKnowledgeArm, openKnowledgeArm as openArm, recallEntryOf,
  settleKnowledgeState,
  type KnowledgeRow,
} from './recallKnowledgeArm';

const reported = vi.hoisted(() => ({ errors: [] as unknown[] }));
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (error: unknown) => { reported.errors.push(error); },
}));

/** No embedding key and every cost lever off: the cut is a plain top-n. */
const env = { COST_LEVERS_ALL: 'off' } as unknown as Env;
const T0 = Date.UTC(2026, 0, 1);
const CTX = { tenantId: 3, projectId: 42 };
const QUERY = 'deploy window';

function hit(over: Partial<KnowledgeRecallHit> & { ref: string }): KnowledgeRecallHit {
  const path = over.ref.split('::')[1] ?? over.ref;
  return {
    tenantId: 3, projectId: 42, rootId: 'repo', kind: 'file', text: `${path} deploy window notes`,
    source: path, revision: 'abc123', importance: 0.5, nodeStale: false, rootStale: false, ...over,
  };
}

function fact(key: string, content: string, fileAnchors?: Array<{ path: string }>): RecalledRow {
  return {
    id: `project:${key}`, key, content, scopeKind: 'project', origin: 'agent', expiresAt: null,
    vectorScore: 0, importance: 0.5, updatedAt: new Date(T0), ...(fileAnchors ? { fileAnchors } : {}),
  } as RecalledRow;
}

interface FakeOptions {
  roots?: number;
  revision?: string;
  tenantId?: number;
  projectId?: number;
  openError?: Error;
  searchError?: Error;
}

function fakeSource(hits: KnowledgeRecallHit[], opts: FakeOptions = {}) {
  const search = vi.fn(async (_query: string, k: number) => {
    if (opts.searchError) throw opts.searchError;
    return hits.slice(0, k);
  });
  const open = vi.fn(async () => {
    if (opts.openError) throw opts.openError;
    return { revision: opts.revision ?? 'rev-1', roots: opts.roots ?? 1, search };
  });
  const source: KnowledgeRecallSource = { tenantId: opts.tenantId ?? 3, projectId: opts.projectId ?? 42, open };
  return { source, open, search };
}

/** The arm opened as recall opens it: from the caller's visible scope chain. */
const openKnowledgeArm = (source: KnowledgeRecallSource | undefined, ctx: MemoryScopeContext) => openArm(source, ctx, visibleScopeChain(ctx));

const factsOnly = (rows: RecalledRow[]): RecallArmSource => ({ load: async () => ({ vector: [], text: rows }) });

beforeEach(() => {
  __clearL1CacheForTests();
  reported.errors.length = 0;
});

describe('openKnowledgeArm', () => {
  it('opens no arm without a source or without a project in the caller scope', async () => {
    const { source, open } = fakeSource([]);
    expect(await openKnowledgeArm(undefined, CTX)).toBeNull();
    expect(await openKnowledgeArm(source, { tenantId: 3 })).toBeNull();
    expect(await openKnowledgeArm(source, { tenantId: 3, projectId: null, ticketId: 9 })).toBeNull();
    expect(open).not.toHaveBeenCalled();
    expect(knowledgeCacheToken(null)).toBe('-');
  });

  it('regression: takes the project from the visible scope chain, so a non-positive project id opens no arm', async () => {
    const { source, open } = fakeSource([]);
    expect(await openKnowledgeArm(source, { tenantId: 3, projectId: 0 })).toBeNull();
    expect(await openArm(source, CTX, [{ kind: 'tenant', id: 0 }])).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('keys the cache on the snapshot revision', async () => {
    const arm = await openKnowledgeArm(fakeSource([], { revision: 'r9' }).source, CTX);
    expect(arm?.token).toBe('kr9');
  });

  it('refuses a source bound to another tenant or project without opening it, and reports it', async () => {
    const { source, open } = fakeSource([], { tenantId: 99 });
    const arm = await openKnowledgeArm(source, CTX);
    expect(open).not.toHaveBeenCalled();
    expect(arm).toMatchObject({ snapshot: null, token: 'k-unavailable' });
    expect(reported.errors).toHaveLength(1);
  });

  it('turns a failing open into an unavailable arm, reported', async () => {
    const arm = await openKnowledgeArm(fakeSource([], { openError: new Error('r2 offline') }).source, CTX);
    expect(arm).toMatchObject({ snapshot: null, unavailable: 'r2 offline' });
    expect(reported.errors).toHaveLength(1);
  });
});

describe('loadKnowledgeArm', () => {
  const open = async (source: KnowledgeRecallSource) => (await openKnowledgeArm(source, CTX))!;

  it('returns ok rows carrying source and revision', async () => {
    const out = await loadKnowledgeArm(await open(fakeSource([hit({ ref: 'src:repo::ops/runbook.md' })]).source), CTX, QUERY, 8);
    expect(out.state).toEqual({ state: 'ok', revision: 'rev-1' });
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]?.knowledge).toEqual({ source: 'ops/runbook.md', revision: 'abc123', rootId: 'repo', stale: false });
  });

  it('is empty, without searching, when no root is indexed', async () => {
    const fake = fakeSource([hit({ ref: 'src:repo::a.md' })], { roots: 0, revision: '' });
    const out = await loadKnowledgeArm(await open(fake.source), CTX, QUERY, 8);
    expect(out.state.state).toBe('empty');
    expect(out.rows).toEqual([]);
    expect(fake.search).not.toHaveBeenCalled();
  });

  it('is empty when the index returns no candidate', async () => {
    const out = await loadKnowledgeArm(await open(fakeSource([]).source), CTX, QUERY, 8);
    expect(out.state).toMatchObject({ state: 'empty', revision: 'rev-1' });
  });

  it('marks the rows of a root whose review is behind its code', async () => {
    const fake = fakeSource([hit({ ref: 'src:repo::a.md', rootStale: true })]);
    const out = await loadKnowledgeArm(await open(fake.source), CTX, QUERY, 8);
    expect(out.state.state).toBe('ok');
    expect(out.rows[0]?.knowledge.stale).toBe(true);
  });

  it('regression: never recalls a graph fact node (the memory arm is the authority for facts)', async () => {
    const fake = fakeSource([
      hit({ ref: 'fact:release-window', kind: 'fact', source: 'fact:release-window', text: 'deploy window lapsed fact' }),
      hit({ ref: 'src:repo::ops/runbook.md' }),
    ]);
    const out = await loadKnowledgeArm(await open(fake.source), CTX, QUERY, 8);
    expect(out.rows.map((r) => r.key)).toEqual(['src:repo::ops/runbook.md']);
  });

  it('is unavailable, reported, when the search throws', async () => {
    const fake = fakeSource([], { searchError: new Error('index blob unreadable') });
    const out = await loadKnowledgeArm(await open(fake.source), CTX, QUERY, 8);
    expect(out).toEqual({ rows: [], state: { state: 'unavailable', revision: 'rev-1', reason: 'index blob unreadable' } });
    expect(reported.errors).toHaveLength(1);
  });

  it('is unavailable when the arm could not open', async () => {
    const arm = (await openKnowledgeArm(fakeSource([], { openError: new Error('offline') }).source, CTX))!;
    const out = await loadKnowledgeArm(arm, CTX, QUERY, 8);
    expect(out.state).toEqual({ state: 'unavailable', reason: 'offline' });
  });

  it('filters private, cross-tenant, cross-project and stale-node hits BEFORE they become ranking rows', async () => {
    const fake = fakeSource([
      hit({ ref: 'src:repo::ops/runbook.md' }),
      hit({ ref: 'src:repo::.env', source: '.env' }),
      hit({ ref: 'src:repo::deploy/server.pem', source: 'deploy/server.pem' }),
      hit({ ref: 'src:repo::other-tenant.md', tenantId: 99 }),
      hit({ ref: 'src:repo::other-project.md', projectId: 7 }),
      hit({ ref: 'fact:claim:old', kind: 'claim', source: 'fact:claim:old', nodeStale: true }),
    ]);
    const out = await loadKnowledgeArm(await open(fake.source), CTX, QUERY, 8);
    expect(out.rows.map((r) => r.key)).toEqual(['src:repo::ops/runbook.md']);
  });

  it('bounds the candidate count to the per-arm pull and the text to the budget', async () => {
    const many = Array.from({ length: 20 }, (_, i) => hit({ ref: `src:repo::doc${i}.md`, text: `deploy window ${'x'.repeat(2000)}` }));
    const fake = fakeSource(many);
    const out = await loadKnowledgeArm(await open(fake.source), CTX, QUERY, 4);
    expect(fake.search).toHaveBeenCalledWith(QUERY, 4);
    expect(out.rows).toHaveLength(4);
    for (const row of out.rows) expect(row.content.length).toBeLessThanOrEqual(KNOWLEDGE_TEXT_MAX_CHARS);
  });
});

describe('dedupeBySource', () => {
  const knowledgeRow = (ref: string, source: string): KnowledgeRow => ({
    id: `knowledge:${ref}`, key: ref, content: 'c', scopeKind: 'project', origin: 'knowledge', expiresAt: null,
    vectorScore: 0, importance: 0.5, updatedAt: null, knowledge: { source, revision: 'r', rootId: 'repo', stale: false },
  });

  it('drops a knowledge hit about a file a higher-ranked fact is anchored to', () => {
    const f = { row: fact('window', 'deploy window', [{ path: 'ops/deploy.md' }]) };
    const k = { row: knowledgeRow('src:repo::ops/deploy.md', 'ops/deploy.md') };
    expect(dedupeBySource([f, k])).toEqual([f]);
  });

  it('regression: a fact anchored to a file survives a higher-ranked knowledge hit about that file', () => {
    const k = { row: knowledgeRow('src:repo::ops/deploy.md', 'ops/deploy.md') };
    const f = { row: fact('window', 'deploy window', [{ path: 'ops/deploy.md' }]) };
    expect(dedupeBySource([k, f])).toEqual([k, f]);
  });

  it('keeps the higher-ranked of a fact and its own fact node', () => {
    const f = { row: fact('window', 'deploy window') };
    const k = { row: knowledgeRow('fact:window', 'fact:window') };
    expect(dedupeBySource([k, f])).toEqual([k]);
  });

  it('keeps one knowledge hit per source file (a section of a file already recalled is dropped)', () => {
    const file = { row: knowledgeRow('src:repo::ops/deploy.md', 'ops/deploy.md') };
    const section = { row: knowledgeRow('src:repo::ops/deploy.md#window', 'ops/deploy.md') };
    expect(dedupeBySource([file, section])).toEqual([file]);
  });

  it('never drops a fact for another fact about the same file', () => {
    const a = { row: fact('a', 'x', [{ path: 'ops/deploy.md' }]) };
    const b = { row: fact('b', 'y', [{ path: 'ops/deploy.md' }]) };
    expect(dedupeBySource([a, b])).toEqual([a, b]);
  });
});

describe('settleKnowledgeState', () => {
  const entry = (key: string, stale: boolean) => ({
    key, content: 'c', scope: 'project' as const, origin: 'knowledge', expiresAt: null,
    kind: 'knowledge' as const, source: key, revision: 'r', root: 'repo', ...(stale ? { stale: true } : {}),
  });

  it('regression: is stale only when a returned entry came from a stale root', () => {
    expect(settleKnowledgeState({ state: 'ok', revision: 'r1' }, [entry('a.md', true)])).toEqual({
      state: 'stale', revision: 'r1', reason: 'review behind its code: repo',
    });
    expect(settleKnowledgeState({ state: 'ok', revision: 'r1' }, [entry('a.md', false)])).toEqual({ state: 'ok', revision: 'r1' });
    expect(settleKnowledgeState({ state: 'ok' }, [])).toEqual({ state: 'ok' });
  });

  it('leaves a state that is not ok as it is', () => {
    expect(settleKnowledgeState({ state: 'unavailable', reason: 'x' }, [entry('a.md', true)])).toEqual({ state: 'unavailable', reason: 'x' });
  });
});

describe('recallEntryOf', () => {
  it('leaves a fact entry exactly as before', () => {
    expect(recallEntryOf(fact('k', 'v'), 'project')).toEqual({ key: 'k', content: 'v', scope: 'project', origin: 'agent', expiresAt: null });
  });
});

describe('recall() with a knowledge source', () => {
  it('regression: ranks a relevant index hit, with source and revision, alongside an eligible memory fact', async () => {
    const { source } = fakeSource([hit({ ref: 'src:repo::ops/runbook.md', text: 'ops/runbook.md the deploy window checklist' })]);
    const { db } = capturingDb([]);
    const result = await recall(env, db, CTX, QUERY, 5, {
      armSource: factsOnly([fact('release-window', 'the deploy window is tuesday')]), now: () => T0, knowledgeSource: source,
    });
    expect(result.ok).toBe(true);
    expect(result.knowledge).toEqual({ state: 'ok', revision: 'rev-1' });
    expect(result.entries?.find((e) => e.key === 'release-window')).toMatchObject({ scope: 'project', origin: 'agent' });
    expect(result.entries?.find((e) => e.kind === 'knowledge')).toEqual({
      key: 'src:repo::ops/runbook.md', content: 'ops/runbook.md the deploy window checklist', scope: 'project',
      origin: 'knowledge', expiresAt: null, kind: 'knowledge', source: 'ops/runbook.md', revision: 'abc123', root: 'repo',
    });
  });

  it('regression: a knowledge hit must clear the same relevance floor as a fact', async () => {
    const { source } = fakeSource([hit({ ref: 'src:repo::styles.css', text: 'styles.css colour tokens' })]);
    const { db } = capturingDb([]);
    const result = await recall(env, db, CTX, QUERY, 5, { armSource: factsOnly([]), now: () => T0, knowledgeSource: source });
    expect(result.entries).toEqual([]);
    expect(result.knowledge?.state).toBe('ok');
  });

  it('regression: an unavailable index still returns the memory facts, with an explicit state', async () => {
    const { source } = fakeSource([], { searchError: new Error('index offline') });
    const { db } = capturingDb([]);
    const result = await recall(env, db, CTX, QUERY, 5, {
      armSource: factsOnly([fact('release-window', 'the deploy window is tuesday')]), now: () => T0, knowledgeSource: source,
    });
    expect(result.ok).toBe(true);
    expect(result.entries?.map((e) => e.key)).toEqual(['release-window']);
    expect(result.knowledge).toMatchObject({ state: 'unavailable', reason: 'index offline' });
  });

  it('regression: an unavailable index is not cached under the healthy revision; the next recall searches again', async () => {
    const { db } = capturingDb([]);
    const armSource = factsOnly([]);
    const broken = fakeSource([], { searchError: new Error('index offline'), revision: 'r1' });
    const healed = fakeSource([hit({ ref: 'src:repo::ops/runbook.md' })], { revision: 'r1' });

    const a = await recall(env, db, CTX, QUERY, 5, { armSource, now: () => T0, knowledgeSource: broken.source });
    const b = await recall(env, db, CTX, QUERY, 5, { armSource, now: () => T0, knowledgeSource: healed.source });

    expect(a.knowledge?.state).toBe('unavailable');
    expect(healed.search).toHaveBeenCalledTimes(1);
    expect(b.knowledge).toEqual({ state: 'ok', revision: 'r1' });
    expect(b.entries?.map((e) => e.key)).toEqual(['src:repo::ops/runbook.md']);
  });

  it('regression: the state is stale only when a returned entry came from a stale root', async () => {
    const { db } = capturingDb([]);
    const stale = fakeSource([hit({ ref: 'src:repo::ops/runbook.md', text: 'ops/runbook.md the deploy window checklist', rootStale: true })], { revision: 's1' });
    const returned = await recall(env, db, CTX, QUERY, 5, { armSource: factsOnly([]), now: () => T0, knowledgeSource: stale.source });
    expect(returned.knowledge).toMatchObject({ state: 'stale', revision: 's1' });
    expect(returned.entries?.[0]).toMatchObject({ kind: 'knowledge', stale: true });

    // The stale root's only hit is below the relevance floor: nothing stale is returned, so the state is ok.
    const cut = fakeSource([hit({ ref: 'src:repo::styles.css', text: 'styles.css colour tokens', rootStale: true })], { revision: 's2' });
    const none = await recall(env, db, CTX, QUERY, 5, { armSource: factsOnly([]), now: () => T0, knowledgeSource: cut.source });
    expect(none.entries).toEqual([]);
    expect(none.knowledge).toEqual({ state: 'ok', revision: 's2' });
  });

  it('regression: a recall with no project scope has no knowledge arm and no knowledge state', async () => {
    const { source, open } = fakeSource([hit({ ref: 'src:repo::a.md' })]);
    const { db } = capturingDb([]);
    const result = await recall(env, db, { tenantId: 3, ticketId: 44 }, QUERY, 5, { armSource: factsOnly([]), knowledgeSource: source });
    expect(open).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, query: QUERY, entries: [] });
  });

  it('regression: never returns more than the caller asked for across both arms', async () => {
    const hits = Array.from({ length: 10 }, (_, i) => hit({ ref: `src:repo::doc${i}.md` }));
    const fake = fakeSource(hits);
    const facts = Array.from({ length: 10 }, (_, i) => fact(`f${i}`, `deploy window fact ${i}`));
    const { db } = capturingDb([]);
    const result = await recall(env, db, CTX, QUERY, 3, { armSource: factsOnly(facts), now: () => T0, knowledgeSource: fake.source });
    expect(result.entries).toHaveLength(3);
    expect(fake.search).toHaveBeenCalledWith(QUERY, 12);
  });

  it('regression: a re-index (new revision) is a new cache key; the same revision is served from cache', async () => {
    const { db } = capturingDb([]);
    const armSource = factsOnly([]);
    const first = fakeSource([hit({ ref: 'src:repo::old.md' })], { revision: 'r1' });
    const again = fakeSource([hit({ ref: 'src:repo::other.md' })], { revision: 'r1' });
    const reindexed = fakeSource([hit({ ref: 'src:repo::new.md' })], { revision: 'r2' });

    const a = await recall(env, db, CTX, QUERY, 5, { armSource, now: () => T0, knowledgeSource: first.source });
    const b = await recall(env, db, CTX, QUERY, 5, { armSource, now: () => T0, knowledgeSource: again.source });
    const c = await recall(env, db, CTX, QUERY, 5, { armSource, now: () => T0, knowledgeSource: reindexed.source });

    expect(a.entries?.map((e) => e.key)).toEqual(['src:repo::old.md']);
    expect(b.entries?.map((e) => e.key)).toEqual(['src:repo::old.md']);
    expect(again.search).not.toHaveBeenCalled();
    expect(c.entries?.map((e) => e.key)).toEqual(['src:repo::new.md']);
  });
});
