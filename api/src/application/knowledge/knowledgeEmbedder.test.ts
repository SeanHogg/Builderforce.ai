import { describe, expect, it } from 'vitest';
import { EMBEDDER_CHAIN, isFingerprintCurrent, parseEmbeddingFingerprint } from '@seanhogg/builderforce-memory/knowledge';
import { MEMORY_EMBEDDING_1024_DIMS, MEMORY_EMBEDDING_1024_MODEL, type EmbeddingEnv } from '../memory/memoryEmbedding';
import { KNOWLEDGE_EMBED_LINK, KNOWLEDGE_EMBED_SPACE, cloudFailoverEmbedder } from './knowledgeEmbedder';

const env = {} as EmbeddingEnv;

describe('the cloud knowledge embedder is the chain\'s declared failover', () => {
  it('is the api link of the declared chain, not the default Bonsai', () => {
    expect(KNOWLEDGE_EMBED_LINK).toBe(EMBEDDER_CHAIN[1]);
    expect(KNOWLEDGE_EMBED_LINK.id).toBe('cloud-failover');
    expect(EMBEDDER_CHAIN[0]!.surfaces).not.toContain('api');
  });

  it('names its model once: the vendor-dispatch id and the pgvector space follow the declaration', () => {
    expect(MEMORY_EMBEDDING_1024_MODEL).toBe(`${KNOWLEDGE_EMBED_LINK.vendor}/${KNOWLEDGE_EMBED_LINK.model}`);
    expect(MEMORY_EMBEDDING_1024_DIMS).toBe(KNOWLEDGE_EMBED_LINK.dimension);
    expect(KNOWLEDGE_EMBED_SPACE.model).toBe(MEMORY_EMBEDDING_1024_MODEL);
    expect(KNOWLEDGE_EMBED_SPACE.dims).toBe(MEMORY_EMBEDDING_1024_DIMS);
  });

  it('fingerprints its vectors in the one format, vendor and width included', () => {
    const port = cloudFailoverEmbedder(env);
    expect(port.dims).toBe(1024);
    expect(parseEmbeddingFingerprint(port.fingerprint)).toEqual({
      vendor: KNOWLEDGE_EMBED_LINK.vendor,
      model: KNOWLEDGE_EMBED_LINK.model,
      revision: KNOWLEDGE_EMBED_LINK.revision,
      dimension: 1024,
      pooling: 'vendor',
      normalised: false,
    });
  });

  it('regression: its fingerprint is never a Bonsai one, so a store moved between hosts is re-embedded, not mixed', () => {
    const bonsai = EMBEDDER_CHAIN[0]!;
    const bonsaiFingerprint = `emb1|${bonsai.vendor}|${bonsai.model}|${bonsai.revision}|1024|${bonsai.pooling}|l2`;
    expect(isFingerprintCurrent(bonsaiFingerprint, cloudFailoverEmbedder(env).fingerprint)).toBe(false);
  });

  it('regression: a store written under the old "<model>#<dims>" fingerprint reads as stale', () => {
    expect(isFingerprintCurrent('cloudflare/@cf/baai/bge-m3#1024', cloudFailoverEmbedder(env).fingerprint)).toBe(false);
  });

  it('answers known texts without a Workers AI call', async () => {
    const stored = Float32Array.from([1, 2, 3]);
    const port = cloudFailoverEmbedder(env, (text) => (text === 'seen' ? stored : undefined));
    expect(await port.embed(['seen'])).toEqual([stored]);
  });
});
