import { describe, expect, it } from 'vitest';
import { embeddingCostMillicents } from './embeddingCost';
import { DEFAULT_CLOUDFLARE_EMBEDDING_MODEL } from './cloudflare';
import { DEFAULT_EMBEDDING_MODEL } from './openrouter';

describe('embeddingCostMillicents', () => {
  it('regression: a paid embedder is priced from its input rate, so the credit debit has a cost to follow', () => {
    // 1M tokens of voyage-3 at its declared input rate; embeddings have no output tokens.
    const cost = embeddingCostMillicents('voyage-3', 1_000_000);
    expect(cost).toBeGreaterThan(0);
    expect(embeddingCostMillicents('voyage-code-3', 1_000_000)!).toBeGreaterThan(cost!);
    expect(embeddingCostMillicents('openai/text-embedding-3-large', 1_000_000)!)
      .toBeGreaterThan(embeddingCostMillicents('openai/text-embedding-3-small', 1_000_000)!);
  });

  it('scales with the tokens embedded', () => {
    expect(embeddingCostMillicents('voyage-3', 2_000_000)).toBe(embeddingCostMillicents('voyage-3', 1_000_000)! * 2);
  });

  it('a free-tier embedder costs zero', () => {
    expect(embeddingCostMillicents(DEFAULT_CLOUDFLARE_EMBEDDING_MODEL, 5_000_000)).toBe(0);
    expect(embeddingCostMillicents('@cf/baai/bge-small-en-v1.5', 5_000_000)).toBe(0);
    expect(embeddingCostMillicents(DEFAULT_EMBEDDING_MODEL, 5_000_000)).toBe(0);
  });

  it('a model this catalog does not declare is left to the price book', () => {
    expect(embeddingCostMillicents('someone/else-embed', 1_000)).toBeUndefined();
  });
});
