import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMBEDDER_CHAIN, isFingerprintCurrent, parseEmbeddingFingerprint } from '@seanhogg/builderforce-memory/knowledge';
import {
  CLOUD_EMBEDDER_DIMS,
  CLOUD_EMBEDDER_FINGERPRINT,
  KNOWLEDGE_EMBED_LINK,
  cloudFailoverEmbedder,
  embedCloudTexts,
  knowledgeEmbeddingAvailable,
  type EmbeddingEnv,
} from './knowledgeEmbedder';

const dispatch = vi.fn();
vi.mock('../llm/embeddingVendors/registry', () => ({
  dispatchEmbeddingVendor: (params: unknown) => dispatch(params),
}));

afterEach(() => dispatch.mockReset());

const env = {} as EmbeddingEnv;
const cf = { CLOUDFLARE_AI_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' } as EmbeddingEnv;
const vector = (dims: number) => Array.from({ length: dims }, () => 0.5);

describe('the cloud knowledge embedder is the chain\'s declared failover', () => {
  it('is the api link of the declared chain, not the default Bonsai', () => {
    expect(KNOWLEDGE_EMBED_LINK).toBe(EMBEDDER_CHAIN[1]);
    expect(KNOWLEDGE_EMBED_LINK.id).toBe('cloud-failover');
    expect(EMBEDDER_CHAIN[0]!.surfaces).not.toContain('api');
  });

  it('names its model once: the width and the fingerprint follow the declaration', () => {
    expect(CLOUD_EMBEDDER_DIMS).toBe(KNOWLEDGE_EMBED_LINK.dimension);
    expect(parseEmbeddingFingerprint(CLOUD_EMBEDDER_FINGERPRINT)).toMatchObject({
      vendor: KNOWLEDGE_EMBED_LINK.vendor,
      model: KNOWLEDGE_EMBED_LINK.model,
      dimension: KNOWLEDGE_EMBED_LINK.dimension,
    });
  });

  it('fingerprints its vectors in the one format, vendor and width included', () => {
    const port = cloudFailoverEmbedder(env);
    expect(port.dims).toBe(CLOUD_EMBEDDER_DIMS);
    expect(port.fingerprint).toBe(CLOUD_EMBEDDER_FINGERPRINT);
    expect(parseEmbeddingFingerprint(port.fingerprint)).toEqual({
      vendor: KNOWLEDGE_EMBED_LINK.vendor,
      model: KNOWLEDGE_EMBED_LINK.model,
      revision: KNOWLEDGE_EMBED_LINK.revision,
      dimension: CLOUD_EMBEDDER_DIMS,
      pooling: 'vendor',
      normalised: false,
    });
  });

  it('regression: its fingerprint is never a Bonsai one, so a store moved between hosts is re-embedded, not mixed', () => {
    const bonsai = EMBEDDER_CHAIN[0]!;
    const bonsaiFingerprint = `emb1|${bonsai.vendor}|${bonsai.model}|${bonsai.revision}|${CLOUD_EMBEDDER_DIMS}|${bonsai.pooling}|l2`;
    expect(isFingerprintCurrent(bonsaiFingerprint, cloudFailoverEmbedder(env).fingerprint)).toBe(false);
  });

  it('regression: a store written under the old "<model>#<dims>" fingerprint reads as stale', () => {
    const legacy = `${KNOWLEDGE_EMBED_LINK.vendor}/${KNOWLEDGE_EMBED_LINK.model}#${CLOUD_EMBEDDER_DIMS}`;
    expect(isFingerprintCurrent(legacy, cloudFailoverEmbedder(env).fingerprint)).toBe(false);
  });

  it('answers known texts without a Workers AI call', async () => {
    const stored = Float32Array.from([1, 2, 3]);
    const port = cloudFailoverEmbedder(env, (text) => (text === 'seen' ? stored : undefined));
    expect(await port.embed(['seen'])).toEqual([stored]);
  });
});

describe('embedCloudTexts — the ONE place the Worker embeds text', () => {
  it('is available only with BOTH Workers AI credentials', () => {
    expect(knowledgeEmbeddingAvailable({ CLOUDFLARE_AI_API_TOKEN: 't' } as EmbeddingEnv)).toBe(false);
    expect(knowledgeEmbeddingAvailable(cf)).toBe(true);
  });

  it('pins the chain link\'s vendor and model, and returns the vectors in input order', async () => {
    dispatch.mockResolvedValueOnce({ data: [{ index: 1, embedding: vector(CLOUD_EMBEDDER_DIMS) }, { index: 0, embedding: vector(CLOUD_EMBEDDER_DIMS).map(() => 0.1) }] });
    const out = await embedCloudTexts(cf, ['a', 'b']);
    expect(out?.[0]![0]).toBe(0.1);
    expect(dispatch.mock.calls[0]![0]).toMatchObject({ model: `${KNOWLEDGE_EMBED_LINK.vendor}/${KNOWLEDGE_EMBED_LINK.model}` });
  });

  it('refuses a wrong-width answer rather than poisoning an index', async () => {
    dispatch.mockResolvedValueOnce({ data: [{ index: 0, embedding: [1, 2, 3] }] });
    expect(await embedCloudTexts(cf, ['q'])).toBeNull();
  });

  it('degrades to null when the vendor throws or no credentials are configured', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    dispatch.mockRejectedValueOnce(new Error('502'));
    expect(await embedCloudTexts(cf, ['q'])).toBeNull();
    expect(await embedCloudTexts(env, ['q'])).toBeNull();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
