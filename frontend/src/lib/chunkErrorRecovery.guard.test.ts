// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  chunkErrorKey,
  chunkRecoveryAlreadyAttempted,
  onNewVersionNotice,
  recoverFromChunkError,
  recoverIfChunkLoadError,
} from './chunkErrorRecovery';

/** The exact production failure: a Brain turn in a long-open tab after a deploy. */
const STALE_CHUNK = 'https://builderforce.ai/_next/static/chunks/53615.90a1a127762d241f.js';
const staleChunkError = () => Object.assign(
  new Error(`Loading chunk 53615 failed.\n(error: ${STALE_CHUNK})`),
  { name: 'ChunkLoadError' },
);

describe('chunkErrorKey', () => {
  it('keys an incident by the failing chunk URL', () => {
    expect(chunkErrorKey(staleChunkError())).toBe(STALE_CHUNK);
    expect(chunkErrorKey(new Error('Failed to load chunk /_next/static/chunks/app_x._.js from module y'))).toBe('/_next/static/chunks/app_x._.js');
  });

  it('falls back to the build when the message names no chunk', () => {
    expect(chunkErrorKey(new Error('Failed to fetch dynamically imported module'))).toMatch(/^build:/);
    expect(chunkErrorKey(undefined)).toMatch(/^build:/);
  });
});

describe('the one guarded reload per incident', () => {
  let reload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    reload = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    vi.stubGlobal('caches', { keys: async () => [], delete: vi.fn() });
  });

  it('regression: a stale chunk reloads once; the same chunk again (even after the window lapses) shows the notice instead', async () => {
    expect(await recoverFromChunkError(false, staleChunkError())).toBe('reloading');
    expect(reload).toHaveBeenCalledTimes(1);

    // The reloaded page hits the very same missing chunk minutes later: the time window has lapsed, the guard has not.
    sessionStorage.setItem('bf-chunk-reload-at', String(Date.now() - 10 * 60_000));
    const notice = vi.fn();
    const off = onNewVersionNotice(notice);
    expect(await recoverFromChunkError(false, staleChunkError())).toBe('notice');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(notice).toHaveBeenCalled();
    expect(chunkRecoveryAlreadyAttempted(staleChunkError())).toBe(true);
    off();
  });

  it('a person clicking Reload always reloads', async () => {
    sessionStorage.setItem(`bf-chunk-reload:${STALE_CHUNK}`, '1');
    expect(await recoverFromChunkError(true, staleChunkError())).toBe('reloading');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never reloads when the guard cannot be written (no sessionStorage): the notice instead, so it cannot loop', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    try {
      expect(await recoverFromChunkError(false, staleChunkError())).toBe('notice');
      expect(reload).not.toHaveBeenCalled();
    } finally {
      setItem.mockRestore();
    }
  });

  it('regression: a second chunk error while the reload is in flight joins it — no notice, no second reload', async () => {
    let finishPurge: () => void = () => undefined;
    vi.stubGlobal('caches', { keys: () => new Promise<string[]>((resolve) => { finishPurge = () => resolve([]); }), delete: vi.fn() });
    const notice = vi.fn();
    const off = onNewVersionNotice(notice);
    notice.mockClear(); // a notice raised by an earlier test is replayed on subscribe
    const first = recoverFromChunkError(false, staleChunkError());
    const sibling = Object.assign(new Error('Loading chunk 777 failed.\n(error: https://builderforce.ai/_next/static/chunks/777.abc.js)'), { name: 'ChunkLoadError' });
    expect(await recoverFromChunkError(false, sibling)).toBe('reloading');
    expect(notice).not.toHaveBeenCalled();
    finishPurge();
    expect(await first).toBe('reloading');
    expect(reload).toHaveBeenCalledTimes(1);
    off();
  });

  it('regression: a Brain turn\'s swallowed ChunkLoadError reaches the recovery; any other error does not', async () => {
    expect(recoverIfChunkLoadError(new Error('Model refused'))).toBe(false);
    expect(recoverIfChunkLoadError(staleChunkError())).toBe(true);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });
});
