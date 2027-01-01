import { afterEach, describe, expect, it, vi } from 'vitest';

const media = vi.hoisted(() => ({ read: vi.fn<(url: string) => Promise<ArrayBuffer>>() }));
vi.mock('./canvasMediaStore', () => ({ readCanvasMediaBytes: media.read }));
const reported = vi.hoisted(() => ({ why: vi.fn() }));
vi.mock('./reportError', () => ({
  recordedFailure: <T,>(what: string, fallback: T) => (caught: unknown) => { reported.why(what, caught); return fallback; },
}));

import { loadMeshTriangles } from './meshPreviewCache';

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
});
