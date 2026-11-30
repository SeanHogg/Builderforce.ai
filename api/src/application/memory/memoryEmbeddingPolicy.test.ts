import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEMORY_EMBEDDING_DIMS, MEMORY_EMBEDDING_FINGERPRINT } from './memoryEmbedding';
import {
  NO_MEMORY_EMBEDDING,
  allDrained,
  backfillDrainedKey,
  embeddedFields,
  memoryEmbeddingFieldsFor,
  memoryQueryVector,
} from './memoryEmbeddingPolicy';
import { __clearL1CacheForTests, setCached } from '../../infrastructure/cache/readThroughCache';
import type { Env } from '../../env';

const dispatch = vi.fn();
vi.mock('../llm/embeddingVendors/registry', () => ({
  dispatchEmbeddingVendor: (params: unknown) => dispatch(params),
}));

afterEach(() => {
  dispatch.mockReset();
  __clearL1CacheForTests();
});

const env = { CLOUDFLARE_AI_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' } as unknown as Env;
const vec = (dims: number) => Array.from({ length: dims }, () => 0.25);

function answer() {
  dispatch.mockImplementation(async (p: { input: string[] }) => ({
    data: p.input.map((_, index) => ({ index, embedding: vec(MEMORY_EMBEDDING_DIMS) })),
  }));
}

describe('memoryEmbeddingFieldsFor (write side)', () => {
  it('regression: a write stores the vector with the CURRENT fingerprint and its time, through the chain\'s one embedder', async () => {
    answer();
    const at = new Date('2026-11-29T00:00:00Z');
    const f = await memoryEmbeddingFieldsFor(env, 'k\nv', at);
    expect(f.embedding1024).toMatch(/^\[/);
    expect(f.embedding1024Fingerprint).toBe(MEMORY_EMBEDDING_FINGERPRINT);
    expect(f.embedded1024At).toBe(at);
    expect(Object.keys(f).sort()).toEqual(['embedded1024At', 'embedding1024', 'embedding1024Fingerprint']);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('regression: the embedder is down — every column is cleared, so the row is stale (never a vector of old content under a current stamp)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    dispatch.mockRejectedValue(new Error('vendor down'));
    expect(await memoryEmbeddingFieldsFor(env, 'k\nv')).toEqual(NO_MEMORY_EMBEDDING);
  });

  it('nothing can embed: every column null, the write still proceeds', async () => {
    expect(await memoryEmbeddingFieldsFor({} as Env, 'k\nv')).toEqual(NO_MEMORY_EMBEDDING);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('embeddedFields stamps the current fingerprint — the same stamp the backfill writes', () => {
    const at = new Date();
    expect(embeddedFields('[1]', at)).toEqual({ embedding1024: '[1]', embedding1024Fingerprint: MEMORY_EMBEDDING_FINGERPRINT, embedded1024At: at });
  });
});

describe('memoryQueryVector (read side)', () => {
  it('is ONE pgvector literal of the current embedder', async () => {
    answer();
    const literal = await memoryQueryVector(env, 'how do we deploy?');
    expect(literal).toMatch(/^\[/);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('is null — lexical recall alone — when the embedder is down or unconfigured', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    dispatch.mockRejectedValue(new Error('vendor down'));
    expect(await memoryQueryVector(env, 'q')).toBeNull();
    expect(await memoryQueryVector({} as Env, 'q')).toBeNull();
  });

  it('an empty query embeds nothing', async () => {
    expect(await memoryQueryVector(env, '  ')).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('allDrained', () => {
  it('is true only when the last lap over EVERY listed store found nothing stale', async () => {
    const kv = { AUTH_CACHE_KV: undefined } as unknown as Env;
    await setCached(kv, backfillDrainedKey('agent_memory'), true);
    expect(await allDrained(kv, ['agent_memory'])).toBe(true);
    expect(await allDrained(kv, ['agent_memory', 'project_facts'])).toBe(false);
  });
});
