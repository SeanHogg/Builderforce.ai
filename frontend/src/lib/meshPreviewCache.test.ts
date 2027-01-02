import { afterEach, describe, expect, it, vi } from 'vitest';

const tenant = vi.hoisted(() => ({ id: 'mine' }));
vi.mock('./auth', () => ({ getStoredTenant: () => tenant }));
const media = vi.hoisted(() => ({ read: vi.fn<(url: string, signal?: AbortSignal) => Promise<ArrayBuffer>>() }));
vi.mock('./canvasMediaStore', () => ({ readCanvasMediaBytes: media.read }));
const reported = vi.hoisted(() => ({ why: vi.fn() }));
vi.mock('./reportError', () => ({
  recordedFailure: <T,>(what: string, fallback: T) => (caught: unknown) => { reported.why(what, caught); return fallback; },
}));

import { loadMeshTriangles, MAX_DOWNLOADS, MAX_MESHES, meshProjectionUrl } from './meshPreviewCache';

/** 1 wide and 5 tall, in a format whose files have Y up. */
const TALL_OBJ = 'v 0 0 0\nv 1 0 0\nv 0 5 0\nf 1 2 3\n';
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

afterEach(() => { vi.restoreAllMocks(); media.read.mockReset(); });

describe('loadMeshTriangles', () => {
  it('regression: reads a private upload through the signed-in reader, once, not with a bare fetch', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    media.read.mockResolvedValue(bytes(TALL_OBJ));
    const url = 'https://api.example/api/brain/uploads/1/private/media/tower.obj';
    expect(await loadMeshTriangles(url)).toHaveLength(1);
    await loadMeshTriangles(url);
    expect(media.read.mock.calls).toEqual([[url]]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it('regression: a Y-up model stands upright on its card instead of lying on its side', async () => {
    media.read.mockResolvedValue(bytes(TALL_OBJ));
    const [triangle] = await loadMeshTriangles('https://files.example/upright.obj');
    // The preview draws Z up: the tall side is the third number.
    expect(Math.max(...triangle!.vertices.map(([, , z]) => z))).toBe(5);
  });

  it('keeps the card\'s own picture when the file cannot be read, and reports why', async () => {
    const gone = new Error('media fetch failed: 404');
    media.read.mockRejectedValue(gone);
    expect(await loadMeshTriangles('https://files.example/gone.glb')).toEqual([]);
    expect(reported.why).toHaveBeenCalledWith('Reading a 3D model for its card preview', gone);
  });

  /** A download that ends only when the test says so, or when it is given up. */
  function slowly() {
    const asked: { url: string; finish: () => void; signal: AbortSignal }[] = [];
    media.read.mockImplementation((url, signal) => new Promise((resolve, reject) => {
      asked.push({ url, signal: signal!, finish: () => resolve(bytes(TALL_OBJ)) });
      signal!.addEventListener('abort', () => reject(signal!.reason as Error));
    }));
    return asked;
  }

  it('regression: a file that could not be read is asked for again the next time it is shown', async () => {
    const url = 'https://files.example/comes-back.obj';
    media.read.mockRejectedValueOnce(new Error('network error')).mockResolvedValue(bytes(TALL_OBJ));
    expect(await loadMeshTriangles(url)).toEqual([]);
    expect(await loadMeshTriangles(url)).toHaveLength(1);
  });

  it('regression: a download is ended once the last view that waits for it has gone, and not before', async () => {
    reported.why.mockClear();
    const asked = slowly();
    const url = 'https://files.example/shared.obj';
    const [first, second] = [new AbortController(), new AbortController()];
    const reads = [loadMeshTriangles(url, 'obj', first.signal), loadMeshTriangles(url, 'obj', second.signal)];
    expect(asked).toHaveLength(1);
    first.abort();
    expect(asked[0]!.signal.aborted).toBe(false);
    second.abort();
    expect(asked[0]!.signal.aborted).toBe(true);
    expect(await Promise.all(reads)).toEqual([[], []]);
    expect(reported.why).not.toHaveBeenCalled();
    // Shown again, it is read again.
    const again = loadMeshTriangles(url, 'obj', new AbortController().signal);
    asked[1]!.finish();
    expect(await again).toHaveLength(1);
  });

  it('regression: a view that has gone already reads nothing', async () => {
    expect(await loadMeshTriangles('https://files.example/never.obj', 'obj', AbortSignal.abort())).toEqual([]);
    expect(media.read).not.toHaveBeenCalled();
  });

  it('regression: the same address in another format, or in another workspace, is a file of its own', async () => {
    media.read.mockImplementation(async () => bytes(TALL_OBJ));
    const url = 'https://files.example/model';
    await loadMeshTriangles(url, 'obj');
    await loadMeshTriangles(url, 'stl');
    expect(media.read).toHaveBeenCalledTimes(2);
    tenant.id = 'other';
    try {
      await loadMeshTriangles(url, 'obj');
    } finally {
      tenant.id = 'mine';
    }
    expect(media.read).toHaveBeenCalledTimes(3);
  });

  it('regression: a limited number of files are downloaded at once, and a limited number kept', async () => {
    const asked = slowly();
    const url = (n: number) => `https://files.example/many-${n}.obj`;
    const { signal } = new AbortController();
    const all = Array.from({ length: MAX_MESHES + 1 }, (_, n) => loadMeshTriangles(url(n), 'obj', signal));
    expect(asked).toHaveLength(MAX_DOWNLOADS);
    for (let n = 0; n < all.length; n += 1) {
      await vi.waitFor(() => expect(asked.length).toBeGreaterThan(n));
      asked[n]!.finish();
    }
    expect((await Promise.all(all)).every((triangles) => triangles.length === 1)).toBe(true);
    media.read.mockReset();
    media.read.mockResolvedValue(bytes(TALL_OBJ));
    await loadMeshTriangles(url(MAX_MESHES));
    expect(media.read).not.toHaveBeenCalled();
    await loadMeshTriangles(url(0));
    expect(media.read).toHaveBeenCalledTimes(1);
  });
});

describe('meshProjectionUrl', () => {
  it('draws one mesh from an angle once, and another mesh as itself', async () => {
    media.read.mockResolvedValueOnce(bytes(TALL_OBJ)).mockResolvedValueOnce(bytes('v 0 0 0\nv 9 0 0\nv 0 1 0\nf 1 2 3\n'));
    const [tall, wide] = [await loadMeshTriangles('https://files.example/tall.obj'), await loadMeshTriangles('https://files.example/wide.obj')];
    const picture = meshProjectionUrl(tall, 30, 20);
    expect(picture).toMatch(/^data:image\/svg\+xml/);
    expect(meshProjectionUrl(tall, 30, 20)).toBe(picture);
    expect(meshProjectionUrl(wide, 30, 20)).not.toBe(picture);
    expect(meshProjectionUrl([], 30, 20)).toBeNull();
  });
});
