// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The storage door loads the reporter lazily; mocking it keeps the report off the network and observable.
const recordedFailure = vi.hoisted(() => vi.fn((_what: string, fallback: unknown) => () => fallback));
vi.mock('@/lib/reportError', () => ({ recordedFailure }));

const KEY = 'brain.guest.composer';

/** A fresh module each time: the composer caches the pick it read. */
async function loadComposer() {
  vi.resetModules();
  return import('./useGuestComposer');
}

describe('guest composer settings through the storage door', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    recordedFailure.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('regression: reads a stored pick and validates each field', async () => {
    window.sessionStorage.setItem(KEY, JSON.stringify({
      modelSelection: { mode: 'model', model: 'm-1' }, effort: 'not-an-effort', thinking: true, webBrowsing: 'yes',
    }));
    const { guestSettings } = await loadComposer();
    const settings = guestSettings();
    expect(settings.modelSelection).toEqual({ mode: 'model', model: 'm-1' });
    expect(settings.effort).toBe('balanced');
    expect(settings.thinking).toBe(true);
    expect(settings.webBrowsing).toBe(false);
  });

  it('regression: a corrupt stored value is the defaults, not a throw', async () => {
    window.sessionStorage.setItem(KEY, '{not json');
    const { guestSettings } = await loadComposer();
    expect(guestSettings().modelSelection).toEqual({ mode: 'auto' });
  });

  it('regression: an unreadable store answers the defaults and is reported (no silent catch)', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const { guestSettings } = await loadComposer();
    expect(guestSettings().effort).toBe('balanced');
    await vi.waitFor(() => expect(recordedFailure.mock.calls.some(([what]) => what.startsWith('Reading sessionStorage'))).toBe(true));
  });

  it('regression: a refused write keeps the in-memory pick and is reported once (no silent catch)', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const { useGuestComposer, guestSettings } = await loadComposer();
    // Loaded after the reset, so the hook and the renderer share one React.
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => useGuestComposer());
    act(() => result.current.onThinkingChange(true));
    act(() => result.current.onWebBrowsingChange(true));
    expect(guestSettings().thinking).toBe(true);
    expect(guestSettings().webBrowsing).toBe(true);
    await vi.waitFor(() => expect(
      recordedFailure.mock.calls.filter(([what]) => what.startsWith('Writing sessionStorage') && what.includes(KEY)),
    ).toHaveLength(1));
  });
});
