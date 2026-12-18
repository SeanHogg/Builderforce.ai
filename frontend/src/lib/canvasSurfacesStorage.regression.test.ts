// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => ({ whats: [] as string[] }));
vi.mock('@/lib/reportError', () => ({
  recordedFailure: (what: string, fallback: unknown) => () => { reported.whats.push(what); return fallback; },
}));

const { CANVAS_LANDING_SURFACE, CANVAS_SURFACE_STORAGE_KEY, readCanvasSurface, writeCanvasSurface } = await import('./canvasSurfaces');

/**
 * The remembered surface goes through THE localStorage door (`./storage`) rather than a local try/catch that only wrote to the
 * console: a store that throws still lands the canvas on the World and never throws out of a write, and the failure is
 * REPORTED (the door's durable report), not just logged.
 */
describe('regression: the remembered canvas surface survives an unavailable store, and the failure is reported', () => {
  afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear(); });

  it('regression: a store that throws on read lands on the World and reports the failure', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError'); });
    expect(readCanvasSurface()).toBe(CANVAS_LANDING_SURFACE);
    await vi.waitFor(() => expect(reported.whats.some((what) => what.includes(CANVAS_SURFACE_STORAGE_KEY))).toBe(true));
  });

  it('regression: a store that throws on write does not throw out of the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(() => writeCanvasSurface('knowledge')).not.toThrow();
  });

  it('regression: a remembered World reading is still restored through the door', () => {
    writeCanvasSurface('knowledge');
    expect(window.localStorage.getItem(CANVAS_SURFACE_STORAGE_KEY)).toBe('knowledge');
    expect(readCanvasSurface()).toBe('knowledge');
  });
});
