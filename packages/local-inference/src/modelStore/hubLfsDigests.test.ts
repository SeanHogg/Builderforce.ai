import { describe, expect, it, vi } from 'vitest';
import { createHubLfsLookup, downloadDigestSourceOf, hubDownloadSource, hubLfsDigests, hubTreeUrl, nextPageUrl } from './hubLfsDigests.js';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const TREE = [
  { path: 'm.gguf', type: 'file', size: 1, lfs: { oid: A, size: 500 } },
  { path: 'sub/n.gguf', type: 'file', size: 1, lfs: { sha256: `sha256:${B.toUpperCase()}`, oid: 'f'.repeat(40), size: 700 } },
  { path: 'README.md', type: 'file', size: 30, lfs: null },
  { path: 'sub', type: 'directory' },
];
const json = (body: unknown) => vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json(body));

describe('hubLfsDigests', () => {
  it('reads the recursive tree bfi hf.rs reads', () => {
    expect(hubTreeUrl('org/repo')).toBe('https://huggingface.co/api/models/org/repo/tree/main?recursive=1');
    expect(hubTreeUrl('org/repo', 'v2')).toBe('https://huggingface.co/api/models/org/repo/tree/v2?recursive=1');
  });

  it('maps each LFS file to its sha256 (lfs.sha256 first, else lfs.oid) and lfs.size; skips non-LFS entries', async () => {
    const fetchImpl = json(TREE);
    const digests = await hubLfsDigests('org/repo', fetchImpl);
    expect(Object.fromEntries(digests)).toEqual({ 'm.gguf': { sha256: A, bytes: 500 }, 'sub/n.gguf': { sha256: B, bytes: 700 } });
    expect(fetchImpl.mock.calls[0]![1]).toMatchObject({ credentials: 'omit' });
  });

  it('throws hub_lfs_lookup_failed on an HTTP error or a body that is not the tree', async () => {
    await expect(hubLfsDigests('r', async () => new Response('x', { status: 500 }))).rejects.toThrow(/hub_lfs_lookup_failed: HTTP 500/);
    await expect(hubLfsDigests('r', json({ error: 'gated' }))).rejects.toThrow(/hub_lfs_lookup_failed/);
  });
});

describe('createHubLfsLookup', () => {
  it('one API call serves every lookup of a repo in a batch, concurrent or one after another', async () => {
    const fetchImpl = json(TREE);
    const lookup = createHubLfsLookup(fetchImpl, () => {});
    const [m, n] = await Promise.all([lookup('org/repo', 'm.gguf'), lookup('org/repo', 'sub/n.gguf')]);
    expect(await lookup('org/repo', 'README.md')).toBeUndefined();
    expect(m).toEqual({ sha256: A, bytes: 500 });
    expect(n).toEqual({ sha256: B, bytes: 700 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('each repo gets its own call, and a new batch window reads the tree again', async () => {
    let now = 0;
    const fetchImpl = json(TREE);
    const lookup = createHubLfsLookup(fetchImpl, () => {}, { batchMs: 1000, clock: () => now });
    await lookup('one', 'm.gguf');
    await lookup('two', 'm.gguf');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    now = 1000;
    await lookup('one', 'm.gguf');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('regression: a failed call (HTTP, network, bad body) is reported, reads as no digest, and is asked again next time', async () => {
    const report = vi.fn();
    const failures = [
      async () => new Response('x', { status: 503 }),
      async () => {
        throw new TypeError('offline');
      },
      async () => Response.json({ not: 'a tree' }),
    ];
    let call = 0;
    const lookup = createHubLfsLookup(async () => failures[call++]!(), report);
    expect(await lookup('r', 'm.gguf')).toBeUndefined();
    expect(await lookup('r', 'm.gguf')).toBeUndefined();
    expect(await lookup('r', 'm.gguf')).toBeUndefined();
    expect(call).toBe(3);
    expect(report).toHaveBeenCalledTimes(3);
  });

  it('regression: a tree split over pages (Link rel="next") is read to the end', async () => {
    const pages = [
      new Response(JSON.stringify([TREE[0]]), { headers: { link: '<https://huggingface.co/api/models/r/tree/main?recursive=1&cursor=2>; rel="next"' } }),
      Response.json([TREE[1], TREE[2]]),
    ];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => pages.shift()!);
    const digests = await hubLfsDigests('r', fetchImpl);
    expect([...digests.keys()]).toEqual(['m.gguf', 'sub/n.gguf']);
    expect(fetchImpl.mock.calls[1]![0]).toBe('https://huggingface.co/api/models/r/tree/main?recursive=1&cursor=2');
  });

  it('regression: a next page off the hub origin is refused, never fetched', async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify([TREE[0]]), { headers: { link: '<https://evil.example/api/models/r/tree/main?cursor=2>; rel="next"' } }),
    );
    await expect(hubLfsDigests('r', fetchImpl)).rejects.toThrow(/hub_lfs_lookup_failed: .*off https:\/\/huggingface\.co/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('nextPageUrl reads only rel="next" and resolves a relative link against the hub', () => {
    expect(nextPageUrl('<https://h/a>; rel="prev", </api/x?c=2>; rel="next"')).toBe('https://huggingface.co/api/x?c=2');
    expect(nextPageUrl('<https://h/a>; rel="prev"')).toBeUndefined();
    expect(nextPageUrl(null)).toBeUndefined();
  });

  it('regression: a tree that loaded but does not list the path is reported, and reads as no digest', async () => {
    const report = vi.fn();
    const lookup = createHubLfsLookup(json(TREE), report);
    expect(await lookup('r', 'gone.gguf')).toBeUndefined();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/^hub_lfs_path_missing: gone\.gguf/) }));
    report.mockClear();
    expect(await lookup('r', 'README.md')).toBeUndefined();
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: an older failed call never drops the newer batch call of the same repo', async () => {
    let now = 0;
    let failFirst!: (e: Error) => void;
    const first = new Promise<Response>((_, reject) => { failFirst = reject; });
    const responses = [() => first, async () => Response.json(TREE)];
    const fetchImpl = vi.fn(async () => responses.shift()!());
    const lookup = createHubLfsLookup(fetchImpl, () => {}, { batchMs: 10, clock: () => now });
    const old = lookup('r', 'm.gguf');
    now = 20;
    expect(await lookup('r', 'm.gguf')).toEqual({ sha256: A, bytes: 500 });
    failFirst(new Error('offline'));
    expect(await old).toBeUndefined();
    // The newer batch's tree still answers: no third call.
    expect(await lookup('r', 'sub/n.gguf')).toEqual({ sha256: B, bytes: 700 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('downloadDigestSourceOf: an artifact entry as is, a hub file through the lookup, else unverified', async () => {
    const lookup = createHubLfsLookup(json(TREE), () => {});
    const artifactFile = { path: 'model.gguf', bytes: 3, sha256: A };
    expect(await downloadDigestSourceOf({ artifactFile }, lookup, 9)).toEqual({ artifactFile });
    expect(await downloadDigestSourceOf({ hubFile: { repo: 'r', path: 'm.gguf' } }, lookup, 9)).toEqual({
      hubFile: { path: 'm.gguf', bytes: 9, lfs: { sha256: A, bytes: 500 } },
    });
    expect(await downloadDigestSourceOf({}, lookup, 9)).toEqual({});
  });

  it('hubDownloadSource carries the API digest when there is one, and only the file without it', async () => {
    const lookup = createHubLfsLookup(json(TREE), () => {});
    expect(await hubDownloadSource(lookup, { repo: 'r', path: 'm.gguf' }, 9)).toEqual({ hubFile: { path: 'm.gguf', bytes: 9, lfs: { sha256: A, bytes: 500 } } });
    expect(await hubDownloadSource(lookup, { repo: 'r', path: 'README.md' }, 9)).toEqual({ hubFile: { path: 'README.md', bytes: 9 } });
    expect(await hubDownloadSource(undefined, { repo: 'r', path: 'm.gguf' }, 9)).toEqual({ hubFile: { path: 'm.gguf', bytes: 9 } });
  });
});
