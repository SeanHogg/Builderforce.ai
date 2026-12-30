import { memoryEmbeddingText } from '@builderforce/agent-tools/recall';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMBEDDER_CHAIN, embedderChainFor, formatEmbeddingFingerprint } from '@seanhogg/builderforce-memory/knowledge';
import {
  MEMORY_EMBEDDING_DIMS,
  MEMORY_EMBEDDING_FINGERPRINT,
  embedMemoryText,
  isMemoryEmbeddingCurrent,
  toVectorLiteral,
} from './memoryEmbedding';
import type { Env } from '../../env';

const dispatch = vi.fn();
vi.mock('../llm/embeddingVendors/registry', () => ({
  dispatchEmbeddingVendor: (params: unknown) => dispatch(params),
}));

afterEach(() => dispatch.mockReset());

const env = { CLOUDFLARE_AI_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' } as unknown as Env;
const vector = (fill: number) => Array.from({ length: MEMORY_EMBEDDING_DIMS }, () => fill);
const link = embedderChainFor('api')[0]!;

/**
 * GAP C2 — the write and query sides must land in the SAME vector space, which is
 * only true while the embedder is the chain's one cloud link and the width is checked.
 */
describe('memory embeddings', () => {
  it('composes doc-side text as key then content', () => {
    expect(memoryEmbeddingText('deploy-command', 'pnpm deploy')).toBe('deploy-command\npnpm deploy');
  });

  it('embeds with the chain\'s cloud link and returns the vector', async () => {
    dispatch.mockResolvedValueOnce({ data: [{ index: 0, embedding: vector(0.5) }] });
    const out = await embedMemoryText(env, 'how do we deploy?');
    expect(out).toHaveLength(MEMORY_EMBEDDING_DIMS);
    expect(dispatch.mock.calls[0]![0]).toMatchObject({ model: `${link.vendor}/${link.model}` });
  });

  it('refuses a wrong-width vector rather than poisoning the index', async () => {
    dispatch.mockResolvedValueOnce({ data: [{ index: 0, embedding: [1, 2, 3] }] });
    expect(await embedMemoryText(env, 'q')).toBeNull();
  });

  it('degrades to null when the vendor throws or no credentials are configured', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    dispatch.mockRejectedValueOnce(new Error('502'));
    expect(await embedMemoryText(env, 'q')).toBeNull();
    expect(await embedMemoryText({} as Env, 'q')).toBeNull();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});

describe('toVectorLiteral', () => {
  it('renders the pgvector literal for a correctly sized vector', () => {
    expect(toVectorLiteral(vector(1))).toBe(`[${Array.from({ length: MEMORY_EMBEDDING_DIMS }, () => '1').join(',')}]`);
  });

  it('rejects a vector of the wrong width and an empty one', () => {
    expect(toVectorLiteral([1, 2, 3])).toBeNull();
    expect(toVectorLiteral([])).toBeNull();
  });
});

describe('isMemoryEmbeddingCurrent — the one stale rule', () => {
  it('is the width and the fingerprint of the chain link, spelled nowhere else', () => {
    expect(MEMORY_EMBEDDING_DIMS).toBe(link.dimension);
    expect(MEMORY_EMBEDDING_FINGERPRINT).toBe(formatEmbeddingFingerprint({
      vendor: link.vendor, model: link.model, revision: link.revision, dimension: link.dimension!, pooling: link.pooling, normalised: link.normalised,
    }));
  });

  it('regression: a row stamped with the current fingerprint is current', () => {
    expect(isMemoryEmbeddingCurrent(MEMORY_EMBEDDING_FINGERPRINT)).toBe(true);
  });

  it('regression: a legacy row with no fingerprint (null / undefined / empty) is stale', () => {
    expect(isMemoryEmbeddingCurrent(null)).toBe(false);
    expect(isMemoryEmbeddingCurrent(undefined)).toBe(false);
    expect(isMemoryEmbeddingCurrent('')).toBe(false);
  });

  it('regression: the old per-row model stamp and another embedder\'s fingerprint are stale', () => {
    expect(isMemoryEmbeddingCurrent(`${link.vendor}/${link.model}`)).toBe(false);
    const bonsai = EMBEDDER_CHAIN[0]!;
    expect(isMemoryEmbeddingCurrent(formatEmbeddingFingerprint({
      vendor: bonsai.vendor, model: bonsai.model, revision: bonsai.revision, dimension: link.dimension!, pooling: bonsai.pooling, normalised: bonsai.normalised,
    }))).toBe(false);
    expect(isMemoryEmbeddingCurrent(formatEmbeddingFingerprint({
      vendor: link.vendor, model: link.model, revision: `${link.revision}-next`, dimension: link.dimension!, pooling: link.pooling, normalised: link.normalised,
    }))).toBe(false);
  });
});
