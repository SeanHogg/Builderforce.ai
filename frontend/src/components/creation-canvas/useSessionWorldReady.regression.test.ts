// @vitest-environment jsdom
/** A session's World is on the device before its first session is opened, so one opened without a connection still draws. */
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const spies = vi.hoisted(() => ({ load: vi.fn<() => Promise<unknown>>(), failed: vi.fn() }));
vi.mock('./canvasLazyPanels', () => ({ loadCanvasWorldSurface: spies.load }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (error: unknown) => { spies.failed(what, error); } }));

const { useSessionWorldReady } = await import('./useSessionWorldReady');

let idle: (() => void) | null = null;
beforeEach(() => {
  idle = null;
  spies.load.mockReset().mockResolvedValue({});
  spies.failed.mockReset();
  vi.stubGlobal('requestIdleCallback', vi.fn((run: () => void) => { idle = run; return 1; }));
  vi.stubGlobal('cancelIdleCallback', vi.fn(() => { idle = null; }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'connection');
});

it('regression: loads the World of a session once the page is idle, not while it is starting', () => {
  renderHook(() => useSessionWorldReady());
  expect(spies.load).not.toHaveBeenCalled();
  idle!();
  expect(spies.load).toHaveBeenCalledTimes(1);
});

it('loads it a little later in a browser that does not say when it is idle', () => {
  vi.useFakeTimers();
  vi.stubGlobal('requestIdleCallback', undefined);
  renderHook(() => useSessionWorldReady());
  expect(spies.load).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2_000);
  expect(spies.load).toHaveBeenCalledTimes(1);
});

it('loads nothing for somebody saving data, nor after the page is left', () => {
  Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
  renderHook(() => useSessionWorldReady());
  expect(idle).toBeNull();
  Reflect.deleteProperty(navigator, 'connection');
  renderHook(() => useSessionWorldReady()).unmount();
  expect(idle).toBeNull();
  expect(spies.load).not.toHaveBeenCalled();
});

it('regression: leaving the page is safe in a browser that cannot take an idle request back, and loads nothing', () => {
  vi.stubGlobal('cancelIdleCallback', undefined);
  const { unmount } = renderHook(() => useSessionWorldReady());
  expect(unmount).not.toThrow();
  idle!();
  expect(spies.load).not.toHaveBeenCalled();
});

it('regression: what the page itself shows comes first, then the session\'s World and its board', async () => {
  let shown: () => void = () => {};
  const after = new Promise<void>((done) => { shown = done; }), board = vi.fn(async () => undefined);
  renderHook(() => useSessionWorldReady(after, board));
  await Promise.resolve();
  expect(idle).toBeNull();
  shown();
  await vi.waitFor(() => expect(idle).not.toBeNull());
  expect(board).not.toHaveBeenCalled();
  idle!();
  expect([spies.load.mock.calls.length, board.mock.calls.length]).toEqual([1, 1]);
});

it('regression: a page left before its own World has come loads nothing more', async () => {
  const after = Promise.resolve();
  renderHook(() => useSessionWorldReady(after)).unmount();
  await after;
  await Promise.resolve();
  expect(idle).toBeNull();
});

it('records a load that failed', async () => {
  const lost = new Error('no connection');
  spies.load.mockRejectedValue(lost);
  renderHook(() => useSessionWorldReady());
  idle!();
  await vi.waitFor(() => expect(spies.failed).toHaveBeenCalledWith('useSessionWorldReady', lost));
});
