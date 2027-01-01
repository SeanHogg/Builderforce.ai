// @vitest-environment jsdom
/** An uploaded model in the World's room is read with the account's token only when it is one of the account's own uploads. */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../bridge/vscodeBridge', () => ({ getToken: () => 'tenant-token', refreshToken: vi.fn(async () => undefined) }));

import { roomModelReader } from './roomModelReader';

const BASE = 'https://api.example';
const answer = (status = 200) => {
  const fetched = vi.fn(async (_url: string, _init?: RequestInit) => new Response(status === 200 ? new Uint8Array([1, 2, 3]) : 'gone', { status }));
  vi.stubGlobal('fetch', fetched);
  return fetched;
};
const headersOf = (fetched: ReturnType<typeof answer>) => (fetched.mock.calls[0]![1]?.headers ?? {}) as Record<string, string>;

afterEach(() => { vi.unstubAllGlobals(); });

describe('roomModelReader', () => {
  it('reads an account upload with the account\'s token', async () => {
    const fetched = answer();
    const bytes = await roomModelReader(BASE)(`${BASE}/api/brain/uploads/1/private/media/tower.glb`);
    expect([...new Uint8Array(bytes)]).toEqual([1, 2, 3]);
    expect(fetched.mock.calls[0]![0]).toBe(`${BASE}/api/brain/uploads/1/private/media/tower.glb`);
    expect(headersOf(fetched).Authorization).toBe('Bearer tenant-token');
  });

  it('regression: never sends the token to another server', async () => {
    const fetched = answer();
    await roomModelReader(BASE)('https://elsewhere.example/api/brain/uploads/tower.glb');
    expect(headersOf(fetched).Authorization).toBeUndefined();
    expect(fetched.mock.calls[0]![1]).toMatchObject({ credentials: 'omit' });
  });

  it('rejects for a file that is not there, so the room can say so', async () => {
    answer(404);
    await expect(roomModelReader(BASE)('https://elsewhere.example/tower.glb')).rejects.toThrow('HTTP 404');
  });
});
