// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('storage read failures are reported once per key (real reportError, network stubbed)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('./apiClient');
    vi.resetModules();
  });

  it('regression: a getItem that always throws settles instead of looping report -> visitor read -> report', async () => {
    vi.resetModules();
    // Only the transport the real reportError ends in is stubbed; the report's own visitor-id read still hits storage.
    const fetchStub = vi.fn(async () => ({ accepted: 1 }));
    vi.doMock('./apiClient', async (importActual) => ({ ...(await importActual<typeof import('./apiClient')>()), apiRequest: fetchStub }));
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError'); });
    const { readLocal } = await import('./storage');

    for (let i = 0; i < 5; i += 1) expect(readLocal('some-key')).toBeNull();
    // The first lazy import of the real reportError chain can be slow; wait for the report, then let any follow-ups settle.
    await vi.waitFor(() => expect(fetchStub.mock.calls.length).toBeGreaterThan(0), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const settled = fetchStub.mock.calls.length;
    // One report for "some-key" (plus at most one for the visitor-id key the report itself reads), never one per read.
    expect(settled).toBeLessThanOrEqual(2);

    for (let i = 0; i < 5; i += 1) readLocal('some-key');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(fetchStub.mock.calls.length).toBe(settled);
  });
});
