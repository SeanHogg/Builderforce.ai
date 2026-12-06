import { describe, expect, it } from 'vitest';
import { apiKeyBucketKey, boardBucketKey, freeModelBucketKey, tenantBucketKey } from './tenantBuckets';

describe('per-API-key buckets', () => {
  it('regression: a key has its own bucket, never the tenant window it also counts against', () => {
    expect(apiKeyBucketKey('abc')).toBe('apikey:abc');
    expect(apiKeyBucketKey('abc')).not.toBe(tenantBucketKey(7));
    expect(apiKeyBucketKey('abc')).not.toBe(boardBucketKey(7));
  });

  it('the free-model default bucket is separate from the key rpm bucket and per key', () => {
    expect(freeModelBucketKey('abc')).toBe('apikey:abc:free');
    expect(freeModelBucketKey('abc')).not.toBe(apiKeyBucketKey('abc'));
    expect(freeModelBucketKey('abc')).not.toBe(freeModelBucketKey('abd'));
  });
});
