import { describe, expect, it, vi } from 'vitest';
import { listPrefixObjects } from './r2PrefixListing';

/** A bucket that pages `total` keys `pageSize` at a time; `stuck` keeps reporting truncated forever. */
function pagedBucket(total: number, pageSize: number, stuck = false) {
  const list = vi.fn(async (opts: { prefix: string; cursor?: string }) => {
    const start = opts.cursor ? Number(opts.cursor) : 0;
    const objects = Array.from({ length: Math.max(0, Math.min(pageSize, total - start)) }, (_, i) => ({ key: `${opts.prefix}k${start + i}` }));
    const next = start + pageSize;
    return stuck || next < total ? { objects, truncated: true, cursor: String(next) } : { objects, truncated: false };
  });
  return { list } as unknown as R2Bucket & { list: typeof list };
}

describe('listPrefixObjects', () => {
  it('collects every page under the prefix', async () => {
    const bucket = pagedBucket(5, 2);
    const objects = await listPrefixObjects(bucket, 'p/');
    expect(objects.map((o) => o.key)).toEqual(['p/k0', 'p/k1', 'p/k2', 'p/k3', 'p/k4']);
    expect(bucket.list).toHaveBeenCalledTimes(3);
    expect(bucket.list.mock.calls[0]![0]).toEqual({ prefix: 'p/' });
  });

  it('stops at maxPages when the listing never stops reporting truncated', async () => {
    const bucket = pagedBucket(0, 1, true);
    await listPrefixObjects(bucket, 'p/', 3);
    expect(bucket.list).toHaveBeenCalledTimes(3);
  });
});
