import { describe, expect, it, vi } from 'vitest';
import { listWorkspaceFiles, workspacePrefix } from './workspaceStore';

/** A bucket whose listing comes back in pages of `pageSize`, following R2's cursor contract. */
function pagedBucket(keys: string[], pageSize: number) {
  const list = vi.fn(async (opts: { prefix: string; cursor?: string }) => {
    const start = opts.cursor ? Number(opts.cursor) : 0;
    const objects = keys.slice(start, start + pageSize).map((key) => ({ key: `${opts.prefix}${key}`, size: key.length, etag: `e-${key}` }));
    const next = start + pageSize;
    return next < keys.length ? { objects, truncated: true, cursor: String(next) } : { objects, truncated: false };
  });
  return { list } as unknown as R2Bucket & { list: typeof list };
}

describe('listWorkspaceFiles', () => {
  it('regression: follows the cursor past the first page instead of stopping at it (M4)', async () => {
    const keys = Array.from({ length: 25 }, (_, i) => `src/file-${String(i).padStart(2, '0')}.ts`);
    const bucket = pagedBucket(keys, 10);
    const files = await listWorkspaceFiles(bucket, 7);
    expect(files.map((f) => f.path)).toEqual(keys);
    expect(bucket.list).toHaveBeenCalledTimes(3);
    expect(bucket.list.mock.calls[0]![0]).toEqual({ prefix: workspacePrefix(7) });
    expect(bucket.list.mock.calls[1]![0]).toEqual({ prefix: workspacePrefix(7), cursor: '10' });
  });

  it('makes one call for a workspace that fits one page', async () => {
    const bucket = pagedBucket(['a.ts'], 10);
    expect(await listWorkspaceFiles(bucket, 7)).toEqual([{ path: 'a.ts', size: 4, etag: 'e-a.ts' }]);
    expect(bucket.list).toHaveBeenCalledTimes(1);
  });
});
