// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../bridge/vscodeBridge', () => ({ getToken: () => 'tenant-token', refreshToken: vi.fn(async () => undefined) }));

import { roomModelReader } from './roomModelReader';

afterEach(() => { vi.unstubAllGlobals(); });

it('regression: does not download a model file past the limit', async () => {
  const cancel = vi.fn();
  const endless = new ReadableStream({ pull(out) { out.enqueue(new Uint8Array(1024 * 1024)); }, cancel });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(endless)));
  await expect(roomModelReader('https://api.example')('https://elsewhere.example/tower.glb')).rejects.toMatchObject({ code: 'too-large' });
  expect(cancel).toHaveBeenCalled();
});

it.each(['https://api.example/api/brain/uploads/1/private/media/tower.glb', 'https://elsewhere.example/tower.glb'])('regression: the request can be given up: %s', async (url) => {
  const { signal } = new AbortController();
  const fetched = vi.fn(async (_url: string, _init?: RequestInit) => new Response(new Uint8Array([1])));
  vi.stubGlobal('fetch', fetched);
  await roomModelReader('https://api.example')(url, signal);
  expect(fetched.mock.lastCall![1]?.signal).toBe(signal);
});
