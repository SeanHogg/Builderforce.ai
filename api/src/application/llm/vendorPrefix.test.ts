import { describe, expect, it } from 'vitest';
import { parseVendorPrefixFrom } from './vendorPrefix';
import { parseEmbeddingVendorPrefix } from './embeddingVendors/registry';

describe('parseVendorPrefixFrom', () => {
  const table = [
    { prefix: 'open/', vendor: 'open' },
    { prefix: 'openrouter/', vendor: 'router' },
    { prefix: 'b/', vendor: 'beta' },
  ] as const;

  it('regression: the vendor and the un-prefixed id for a prefixed id', () => {
    expect(parseVendorPrefixFrom('b/model-1', table)).toEqual({ vendor: 'beta', modelId: 'model-1' });
    expect(parseVendorPrefixFrom('openrouter/x/y', table)).toEqual({ vendor: 'router', modelId: 'x/y' });
  });

  it('regression: the first matching entry in table order wins', () => {
    const overlapping = [
      { prefix: 'a/', vendor: 'first' },
      { prefix: 'a/b/', vendor: 'second' },
    ];
    expect(parseVendorPrefixFrom('a/b/c', overlapping)).toEqual({ vendor: 'first', modelId: 'b/c' });
    expect(parseVendorPrefixFrom('a/b/c', [...overlapping].reverse())).toEqual({ vendor: 'second', modelId: 'c' });
  });

  it('regression: no match is null (bare id, unknown prefix, prefix not at the start, empty table)', () => {
    expect(parseVendorPrefixFrom('model-1', table)).toBeNull();
    expect(parseVendorPrefixFrom('zeta/model-1', table)).toBeNull();
    expect(parseVendorPrefixFrom('x-b/model-1', table)).toBeNull();
    expect(parseVendorPrefixFrom('b', table)).toBeNull();
    expect(parseVendorPrefixFrom('b/model', [])).toBeNull();
  });
});

describe('parseEmbeddingVendorPrefix', () => {
  it('regression: openrouter/, voyage/ and cloudflare/ select their vendor and strip only that prefix', () => {
    expect(parseEmbeddingVendorPrefix('openrouter/openai/text-embedding-3-small')).toEqual({ vendor: 'openrouter', modelId: 'openai/text-embedding-3-small' });
    expect(parseEmbeddingVendorPrefix('voyage/voyage-3-lite')).toEqual({ vendor: 'voyage', modelId: 'voyage-3-lite' });
    expect(parseEmbeddingVendorPrefix('cloudflare/@cf/baai/bge-m3')).toEqual({ vendor: 'cloudflare', modelId: '@cf/baai/bge-m3' });
  });

  it('regression: a slash-namespaced OpenRouter id without a vendor prefix is not a vendor selector', () => {
    expect(parseEmbeddingVendorPrefix('openai/text-embedding-3-small')).toBeNull();
    expect(parseEmbeddingVendorPrefix('voyage-3-lite')).toBeNull();
    expect(parseEmbeddingVendorPrefix('')).toBeNull();
  });
});
