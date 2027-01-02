import { beforeEach, expect, it, vi } from 'vitest';

const stream = vi.fn();
vi.mock('@/lib/builderforceApi', () => ({ brain: {} }));
vi.mock('@/lib/apiClient', () => ({ apiRequestStream: (path: string, init: RequestInit) => stream(path, init) }));
vi.mock('@/lib/auth', () => ({ AUTH_API_URL: 'https://api.example.com' }));
const onDevice = vi.fn();
vi.mock('./boardMediaStore', () => ({ readCanvasMediaBytes: (url: string) => onDevice(url) }));

import { readCanvasMediaBytes } from './canvasMediaStore';

const URL_OF_MODEL = 'https://api.example.com/api/brain/uploads/7/u/tower.glb';

beforeEach(() => { stream.mockReset(); vi.unstubAllGlobals(); });

it('reads a model file through the signed-in request', async () => {
  stream.mockResolvedValue(new Response(new Uint8Array([1, 2, 3])));
  expect([...new Uint8Array(await readCanvasMediaBytes(URL_OF_MODEL))]).toEqual([1, 2, 3]);
  expect(stream).toHaveBeenCalledWith('/api/brain/uploads/7/u/tower.glb', undefined);
});

it.each([URL_OF_MODEL, 'https://files.example/tower.glb'])('regression: gives up the request itself, and says so in the caller\'s own words: %s', async (url) => {
  const { signal } = new AbortController();
  const asked = vi.fn(async (_url: string, _init: RequestInit): Promise<Response> => { throw new TypeError('network error'); });
  stream.mockImplementation(asked);
  vi.stubGlobal('fetch', asked);
  await expect(readCanvasMediaBytes(url, signal)).rejects.not.toMatchObject({ name: 'AbortError' });
  expect(asked.mock.lastCall![1].signal).toBe(signal);
  await expect(readCanvasMediaBytes(url, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
});

it('regression: does not download a model file past the limit', async () => {
  const cancel = vi.fn();
  stream.mockResolvedValue(new Response(new ReadableStream({ pull(out) { out.enqueue(new Uint8Array(1024 * 1024)); }, cancel })));
  await expect(readCanvasMediaBytes(URL_OF_MODEL)).rejects.toMatchObject({ code: 'too-large' });
  expect(cancel).toHaveBeenCalled();
});

it.each(['media:1', 'blob:page/1'])('regression: reads a file kept on this device from there, and asks no server for it: %s', async (url) => {
  const fetched = vi.fn();
  vi.stubGlobal('fetch', fetched);
  onDevice.mockResolvedValueOnce(new Blob([new Uint8Array([4, 5])]));
  expect([...new Uint8Array(await readCanvasMediaBytes(url))]).toEqual([4, 5]);
  expect(onDevice).toHaveBeenLastCalledWith(url);
  expect(stream).not.toHaveBeenCalled();
  expect(fetched).not.toHaveBeenCalled();
});

it('fails for a file this device does not have', async () => {
  onDevice.mockResolvedValueOnce(undefined);
  await expect(readCanvasMediaBytes('media:elsewhere')).rejects.toThrow('not on this device');
});
