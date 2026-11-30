import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKFILL_BATCHES, backfillCursorKey, runMemoryEmbeddingBackfill } from './memoryEmbeddingBackfill';
import { backfillDrainedKey } from './memoryEmbeddingPolicy';
import { MEMORY_EMBEDDING_DIMS, MEMORY_EMBEDDING_FINGERPRINT } from './memoryEmbedding';
import { __clearL1CacheForTests, peekCached, setCached } from '../../infrastructure/cache/readThroughCache';
import type { Env } from '../../env';

const doubles = vi.hoisted(() => ({
  dispatch: vi.fn(),
  stale: vi.fn(),
}));

vi.mock('../llm/embeddingVendors/registry', () => ({
  dispatchEmbeddingVendor: (params: unknown) => doubles.dispatch(params),
}));
vi.mock('./memorySemanticRecall', async () => {
  const actual = await vi.importActual<typeof import('./memorySemanticRecall')>('./memorySemanticRecall');
  return { ...actual, staleEmbeddings: doubles.stale };
});

afterEach(() => {
  doubles.dispatch.mockReset();
  doubles.stale.mockReset();
  __clearL1CacheForTests();
});

function answer() {
  doubles.dispatch.mockImplementation(async (p: { input: string[] }) => ({
    data: p.input.map((_, index) => ({ index, embedding: Array.from({ length: MEMORY_EMBEDDING_DIMS }, () => 0.5) })),
  }));
}

function updatesDb() {
  const sets: Array<Record<string, unknown>> = [];
  const db = { update: () => ({ set: (s: Record<string, unknown>) => { sets.push(s); return { where: async () => undefined }; } }) };
  return { db: db as never, sets };
}

const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `id-${String(from + i).padStart(4, '0')}`, key: `k${from + i}`, content: 'c' }));
const cf = { CLOUDFLARE_AI_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' } as unknown as Env;
const only = (store: string, claim: (after: string) => unknown[]) =>
  async (_db: unknown, s: string, after: string) => (s === store ? claim(after) : []);

describe('runMemoryEmbeddingBackfill — the fingerprint sweep (1371)', () => {
  it('skips entirely when the embedder has no credentials', async () => {
    const { db } = updatesDb();
    expect(await runMemoryEmbeddingBackfill({} as Env, db)).toEqual({ memories: 0, projectFacts: 0, skipped: 'no_embedding_key' });
    expect(doubles.stale).not.toHaveBeenCalled();
  });

  it('regression: a stale row is re-embedded through the chain and stamped with the CURRENT fingerprint, nothing else touched', async () => {
    answer();
    doubles.stale.mockImplementation(only('agent_memory', (after) => (after === '' ? rows(0, 2) : [])));
    const { db, sets } = updatesDb();
    const r = await runMemoryEmbeddingBackfill(cf, db, 4);
    expect(r).toMatchObject({ memories: 2, projectFacts: 0, runDeltaFindings: 0 });
    expect(sets).toHaveLength(2);
    expect(Object.keys(sets[0]!).sort()).toEqual(['embedded1024At', 'embedding1024', 'embedding1024Fingerprint']);
    expect(sets[0]!.embedding1024Fingerprint).toBe(MEMORY_EMBEDDING_FINGERPRINT);
  });

  it('claims stale rows (not "rows with no vector"): the claim is asked per store, from the persisted cursor', async () => {
    answer();
    doubles.stale.mockResolvedValue([]);
    const { db } = updatesDb();
    await runMemoryEmbeddingBackfill(cf, db, 4);
    expect(doubles.stale.mock.calls.map((c) => c[1]).sort()).toEqual(['agent_memory', 'project_facts', 'run_delta_findings']);
  });

  it('stamps a run-delta finding with its own fingerprint column, embedded as its card text alone', async () => {
    answer();
    doubles.stale.mockImplementation(only('run_delta_findings', (after) => (after === '' ? [{ id: 'f1', key: 'rule', content: 'card text' }] : [])));
    const { db, sets } = updatesDb();
    const r = await runMemoryEmbeddingBackfill(cf, db, 4);
    expect(r.runDeltaFindings).toBe(1);
    expect(Object.keys(sets[0]!).sort()).toEqual(['embedding', 'embeddingFingerprint', 'embeddedAt']);
    expect(sets[0]!.embeddingFingerprint).toBe(MEMORY_EMBEDDING_FINGERPRINT);
    expect(doubles.dispatch.mock.calls[0]![0].input).toEqual(['card text']);
  });

  it('is BOUNDED and RESUMABLE: walks keyset batches from the persisted cursor and stops at the batch limit', async () => {
    answer();
    await setCached(cf, backfillCursorKey('agent_memory'), 'id-0100');
    const afters: string[] = [];
    doubles.stale.mockImplementation(only('agent_memory', (after) => {
      afters.push(after);
      return rows(after ? Number(after.slice(3)) + 1 : 0, 2); // always a full batch: the table never ends this run
    }));
    const { db } = updatesDb();
    await runMemoryEmbeddingBackfill(cf, db, 2);
    expect(afters[0]).toBe('id-0100');
    expect(afters).toHaveLength(BACKFILL_BATCHES);
    expect(await peekCached<string>(cf, backfillCursorKey('agent_memory'))).toBe(`id-${String(100 + 2 * BACKFILL_BATCHES).padStart(4, '0')}`);
  });

  it('wraps the cursor on a short batch and marks a store drained only on an empty lap from the start', async () => {
    answer();
    doubles.stale.mockImplementation(only('agent_memory', (after) => (after === '' ? rows(0, 1) : [])));
    const { db } = updatesDb();
    await runMemoryEmbeddingBackfill(cf, db, 4);
    expect(await peekCached<string>(cf, backfillCursorKey('agent_memory'))).toBe('');
    expect(await peekCached<boolean>(cf, backfillDrainedKey('agent_memory'))).toBe(false);
    expect(await peekCached<boolean>(cf, backfillDrainedKey('project_facts'))).toBe(true);
  });

  it('does not advance past a batch the vendor would not embed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    doubles.dispatch.mockRejectedValue(new Error('vendor down'));
    doubles.stale.mockImplementation(only('agent_memory', () => rows(5, 2)));
    const { db } = updatesDb();
    await runMemoryEmbeddingBackfill(cf, db, 2);
    expect(doubles.stale.mock.calls.filter((c) => c[1] === 'agent_memory')).toHaveLength(1);
    expect(await peekCached<string>(cf, backfillCursorKey('agent_memory'))).toBe('');
  });

  it('regression: its cursor and drained flags are new keys, so a lap never resumes from the old "no vector" sweep\'s cursor', () => {
    expect(backfillCursorKey('agent_memory')).not.toContain('1024');
    expect(backfillDrainedKey('agent_memory')).not.toContain('1024');
  });
});
