import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFetchSink } from '../shared/transport';
import { setUnrefTimeout } from '../shared/timers';
import { createErrorQueue } from './delivery';

/** A timer handle that records whether it was `unref`'d. */
function fakeTimerHost() {
  const handles: Array<{ unref: ReturnType<typeof vi.fn>; fire: () => void }> = [];
  const fake = vi.fn((callback: () => void) => {
    const handle = { unref: vi.fn(), fire: callback };
    handles.push(handle);
    return handle;
  });
  vi.stubGlobal('setTimeout', fake);
  vi.stubGlobal('clearTimeout', vi.fn());
  return handles;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('non-blocking timers', () => {
  it('unrefs the timeout it creates when the host supports it', () => {
    const handles = fakeTimerHost();
    setUnrefTimeout(() => {}, 10);
    expect(handles).toHaveLength(1);
    expect(handles[0]!.unref).toHaveBeenCalledTimes(1);
  });

  it('does not throw where the handle has no unref (browser)', () => {
    vi.stubGlobal('setTimeout', vi.fn(() => 7));
    expect(() => setUnrefTimeout(() => {}, 10)).not.toThrow();
  });

  it('regression: errors client timers do not keep a Node process alive', async () => {
    const handles = fakeTimerHost();

    // The retry backoff sleep.
    void createFetchSink().sleep(1000);
    expect(handles).toHaveLength(1);
    expect(handles[0]!.unref).toHaveBeenCalledTimes(1);

    // The outbox's batch-wait timer, armed by the first queued event.
    const queue = createErrorQueue(
      { key: 'bfq_test', endpoint: 'https://api.example.com/api/quality-ingest' } as never,
      { maxBatch: 100, flushIntervalMs: 5000 },
      { post: async () => ({ status: 202 }), sleep: async () => {} },
    );
    queue.enqueue({ message: 'boom' } as never);
    expect(handles.length).toBeGreaterThan(1);
    for (const handle of handles) expect(handle.unref).toHaveBeenCalled();
    queue.close();
  });
});
