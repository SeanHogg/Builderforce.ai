// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The setup file answers "reachable" for every test; this one is about the real probe.
vi.mock('./originReachability', async (importOriginal) => await importOriginal<typeof import('./originReachability')>());
const reported = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock('./reportError', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./reportError')>()),
  recordedFailure: (what: string, fallback: unknown) => (caught: unknown) => { reported.calls.push([what, caught]); return fallback; },
}));

const { chunkRecoveryAlreadyAttempted, holdChunkReloadWhile, onNewVersionNotice, recoverFromChunkError, settledRecovery } = await import('./chunkErrorRecovery');

const chunkError = () => Object.assign(
  new Error('Loading chunk 43736 failed.\n(error: https://builderforce.ai/_next/static/chunks/43736.291c4dbb19634858.js)'),
  { name: 'ChunkLoadError' },
);

describe('a chunk that fails with no network', () => {
  const reload = vi.fn();
  const deleteCache = vi.fn(async () => true);
  const unregister = vi.fn(async () => true);
  const fetchMock = vi.fn();
  const notice = vi.fn();
  let unsubscribe = () => {};
  const online = (value: boolean) => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value); };
  const expectUntouched = () => {
    expect(reload).not.toHaveBeenCalled();
    expect(deleteCache).not.toHaveBeenCalled();
    expect(unregister).not.toHaveBeenCalled();
    expect(notice).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
    expect(chunkRecoveryAlreadyAttempted(chunkError())).toBe(false);
  };
  const expectRecovers = async () => {
    expect(await recoverFromChunkError(false, chunkError())).toBe('reloading');
    expect(deleteCache).toHaveBeenCalledWith('bf-static-1');
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    reported.calls = [];
    sessionStorage.clear();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistrations: async () => [{ unregister }] } });
    vi.stubGlobal('caches', { keys: async () => ['bf-static-1'], delete: deleteCache });
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation(async () => new Response(null, { status: 200 }));
    unsubscribe = onNewVersionNotice(notice);
  });
  afterEach(() => {
    unsubscribe();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('regression: offline keeps the caches, the worker and the guard, and reports; once online the same chunk recovers', async () => {
    online(false);
    const error = chunkError();
    expect(await recoverFromChunkError(false, error)).toBe('offline');
    expectUntouched();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(reported.calls).toEqual([[expect.stringContaining('unreachable'), error]]);

    online(true);
    await expectRecovers();
  });

  it('regression: a browser that claims to be online but cannot reach this origin is offline too', async () => {
    online(true);
    fetchMock.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
    expect(await recoverFromChunkError(false, chunkError())).toBe('offline');
    expectUntouched();

    fetchMock.mockImplementation(async () => new Response(null, { status: 200 }));
    await expectRecovers();
  });

  it('regression: two chunks failing together offline both leave the app alone', async () => {
    online(true);
    fetchMock.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
    const outcomes = await Promise.all([recoverFromChunkError(false, chunkError()), recoverFromChunkError(false, chunkError())]);
    expect(outcomes).toEqual(['offline', 'offline']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectUntouched();
  });

  it('regression: a page left while the probe is pending keeps the incident\'s one reload', async () => {
    online(true);
    let answer: (response: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => { answer = resolve; }));
    const recovery = recoverFromChunkError(false, chunkError());
    expect(chunkRecoveryAlreadyAttempted(chunkError())).toBe(true);
    window.dispatchEvent(new Event('pagehide'));
    expect(sessionStorage.length).toBe(0);
    answer(new Response(null, { status: 503 }));
    expect(await recovery).toBe('offline');
  });

  it('regression: a page left during the probe and restored from the back/forward cache still gets its one reload', async () => {
    online(true);
    let answer: (response: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => { answer = resolve; }));
    const recovery = recoverFromChunkError(false, chunkError());
    window.dispatchEvent(new Event('pagehide'));
    answer(new Response(null, { status: 200 }));
    expect(await recovery).toBe('reloading');
    expect(notice).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(chunkRecoveryAlreadyAttempted(chunkError())).toBe(true);
  });

  describe('a reload held while it is under way', () => {
    let finishPurge: () => void = () => {};
    let unsaved = false;
    let releaseHold = () => {};
    const sibling = () => Object.assign(new Error('Loading chunk 777 failed.'), { name: 'ChunkLoadError' });
    beforeEach(() => {
      online(true);
      unsaved = false;
      releaseHold = holdChunkReloadWhile(() => unsaved);
      vi.stubGlobal('caches', { keys: () => new Promise<string[]>((resolve) => { finishPurge = () => resolve([]); }), delete: deleteCache });
    });
    afterEach(() => { releaseHold(); });

    it('regression: a sibling failure hears that the reload was held, not "reloading" for ever', async () => {
      const first = recoverFromChunkError(false, chunkError());
      const joined = await recoverFromChunkError(false, sibling());
      expect(joined).toBe('reloading');
      const shown = settledRecovery(joined);
      unsaved = true;
      finishPurge();
      expect(await first).toBe('notice');
      expect(await shown).toBe('notice');
      expect(reload).not.toHaveBeenCalled();
    });

    it('regression: a person\'s Reload during the purge reloads although work is unsaved', async () => {
      const first = recoverFromChunkError(false, chunkError());
      await recoverFromChunkError(false, sibling()); // the purge is under way
      unsaved = true;
      const forced = recoverFromChunkError(true);
      finishPurge();
      expect(await Promise.all([first, forced])).toEqual(['reloading', 'reloading']);
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });

  it('regression: an edit made during the purge holds the reload, and spends nothing', async () => {
    online(true);
    let unsaved = false;
    const release = holdChunkReloadWhile(() => unsaved);
    deleteCache.mockImplementationOnce(async () => { unsaved = true; return true; });
    expect(await recoverFromChunkError(false, chunkError())).toBe('notice');
    release();
    expect(reload).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });

  it('regression: a person\'s Reload while offline reloads and purges nothing', async () => {
    online(false);
    expect(await recoverFromChunkError(true)).toBe('reloading');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(deleteCache).not.toHaveBeenCalled();
    expect(unregister).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });
});
