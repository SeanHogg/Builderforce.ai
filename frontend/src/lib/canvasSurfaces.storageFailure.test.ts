// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// The storage door loads the reporter lazily; mocking it keeps the report off the network and observable.
const recordedFailure = vi.hoisted(() => vi.fn((_what: string, fallback: unknown) => () => fallback));
vi.mock('./reportError', () => ({ recordedFailure }));

import { CANVAS_LANDING_SURFACE, CANVAS_SURFACE_STORAGE_KEY, readCanvasSurface, writeCanvasSurface } from './canvasSurfaces';

describe('canvasSurfaces through the storage door', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    recordedFailure.mockClear();
  });

  it('regression: a getItem that throws lands on the World and reports the failure instead of console-only', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    expect(readCanvasSurface()).toBe(CANVAS_LANDING_SURFACE);
    await vi.waitFor(() => expect(recordedFailure).toHaveBeenCalled());
  });

  it('regression: a setItem that throws does not throw out of writeCanvasSurface, and is reported once per key', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    // `knowledge` is a remembered World reading, so the write is attempted (and fails) rather than skipped.
    expect(() => writeCanvasSurface('knowledge')).not.toThrow();
    expect(() => writeCanvasSurface('knowledge')).not.toThrow();
    expect(setItem).toHaveBeenCalledWith(CANVAS_SURFACE_STORAGE_KEY, 'knowledge');

    // Before: the refused write was `false` and nothing looked at it. Now the door reports it, once for the key.
    const writeReports = () => recordedFailure.mock.calls.filter(([what]) => what.startsWith('Writing') && what.includes(CANVAS_SURFACE_STORAGE_KEY));
    await vi.waitFor(() => expect(writeReports()).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(writeReports()).toHaveLength(1);
  });

  it('restores a remembered World reading when storage works', () => {
    window.localStorage.setItem(CANVAS_SURFACE_STORAGE_KEY, 'knowledge');
    expect(readCanvasSurface()).toBe('knowledge');
    window.localStorage.removeItem(CANVAS_SURFACE_STORAGE_KEY);
  });
});
