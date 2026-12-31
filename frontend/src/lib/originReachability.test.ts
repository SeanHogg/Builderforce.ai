// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The setup file replaces the probe for every other test.
vi.mock('./originReachability', async (importOriginal) => await importOriginal<typeof import('./originReachability')>());
const { isOriginReachable, PROBE_TIMEOUT_MS } = await import('./originReachability');

describe('isOriginReachable', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('asks this origin with a request the service worker never answers from its cache', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    expect(await isOriginReachable()).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/^\//);
    // `public/sw.js` leaves every method but GET to the network.
    expect(init).toMatchObject({ method: 'HEAD', cache: 'no-store' });
  });

  it.each([403, 404, 500])('is false for a %s answer', async (status) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));
    expect(await isOriginReachable()).toBe(false);
  });

  it('is false for a redirect: it is refused, never followed to a sign-in or captive page', async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      if (init.redirect === 'error') throw new TypeError('Failed to fetch');
      return new Response(null, { status: 200 });
    });
    expect(await isOriginReachable()).toBe(false);
  });

  it('is false for an outage answer, and asks nothing when the browser says it is offline', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    expect(await isOriginReachable()).toBe(false);
    fetchMock.mockClear();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await isOriginReachable()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is false when nothing answers within the bound, and the next call asks again', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const answer = isOriginReachable();
    await vi.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS);
    expect(await answer).toBe(false);
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    expect(await isOriginReachable()).toBe(true);
  });
});
