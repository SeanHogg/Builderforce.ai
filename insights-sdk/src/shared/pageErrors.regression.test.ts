import { afterEach, describe, expect, it, vi } from 'vitest';
import { QualityClient } from '../errors';
import { watchErrors } from '../replay/errors';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('one page-error listener pair for the whole package', () => {
  it('regression: two separately loaded module instances share one listener pair', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const count = (type: string) => add.mock.calls.filter(([t]) => t === type).length;

    vi.resetModules();
    const first = await import('./pageErrors');
    vi.resetModules();
    const second = await import('./pageErrors');
    expect(second.subscribePageErrors).not.toBe(first.subscribePageErrors);

    const heardFirst = vi.fn();
    const heardSecond = vi.fn();
    const stopFirst = first.subscribePageErrors(heardFirst);
    const stopSecond = second.subscribePageErrors(heardSecond);

    expect(count('error')).toBe(1);
    expect(count('unhandledrejection')).toBe(1);

    window.dispatchEvent(new ErrorEvent('error', { message: 'boom', error: new Error('boom') }));
    expect(heardFirst).toHaveBeenCalledTimes(1);
    expect(heardSecond).toHaveBeenCalledTimes(1);

    stopFirst();
    stopSecond();
  });

  it('regression: errors client + replay started together install exactly one window `error` and one `unhandledrejection` listener, and both receive the event', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const count = (spy: typeof add, type: string) => spy.mock.calls.filter(([t]) => t === type).length;

    const fetchFn = vi.fn(async () => ({ ok: true, status: 202, headers: new Headers() }));
    const client = new QualityClient({
      key: 'bfq_test',
      endpoint: 'https://api.example.com/api/quality-ingest',
      framePreview: false,
      fetchFn: fetchFn as never,
    });
    const replayHeard = vi.fn();
    const stopReplay = watchErrors(replayHeard);

    expect(count(add, 'error')).toBe(1);
    expect(count(add, 'unhandledrejection')).toBe(1);

    const err = new Error('boom');
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom', error: err, filename: 'https://shop.example/app.js' }));
    const rejection = new Event('unhandledrejection') as Event & { reason?: unknown };
    rejection.reason = new Error('rejected');
    window.dispatchEvent(rejection);

    // Replay saw both…
    expect(replayHeard).toHaveBeenCalledTimes(2);
    expect(replayHeard).toHaveBeenNthCalledWith(1, 'boom', err.stack);
    // …and so did the error client, which queued them for its next flush.
    await client.flush();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const sent = JSON.parse((fetchFn.mock.calls[0] as unknown as [string, { body: string }])[1].body) as Array<{ message: string; url: string | null }>;
    expect(sent.map((e) => e.message)).toEqual(['boom', 'rejected']);
    expect(sent[0]!.url).toBe('https://shop.example/app.js');

    // Leaving one subscriber keeps the pair; leaving the last removes it.
    stopReplay();
    expect(count(remove, 'error')).toBe(0);
    client.close();
    expect(count(remove, 'error')).toBe(1);
    expect(count(remove, 'unhandledrejection')).toBe(1);
  });
});
