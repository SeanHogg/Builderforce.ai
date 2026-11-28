import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertDelivered,
  backoffMs,
  createFetchSink,
  DeliveryError,
  MAX_ATTEMPTS,
  parseRetryAfter,
  postJson,
  postWithRetry,
  sendBeaconJson,
  type BatchSink,
  type PostResult,
} from './transport';

const OPTS = { keepalive: false, gzip: false };

function sinkOf(results: Array<PostResult | Error>) {
  const sleep = vi.fn(async (_ms: number) => {});
  const post = vi.fn(async () => {
    const next = results.shift() ?? { status: 202 };
    if (next instanceof Error) throw next;
    return next;
  });
  const sink: BatchSink = { post, sleep };
  return { sink, post, sleep };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('parseRetryAfter', () => {
  it('reads seconds and HTTP dates, and ignores junk', () => {
    expect(parseRetryAfter('3')).toBe(3000);
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter('soon')).toBeUndefined();
    const inTenSeconds = new Date(Date.now() + 10_000).toUTCString();
    expect(parseRetryAfter(inTenSeconds)).toBeGreaterThan(5_000);
  });
});

describe('backoffMs', () => {
  it('doubles from 200 ms and caps at 30 s', () => {
    expect([0, 1, 2, 3].map(backoffMs)).toEqual([200, 400, 800, 1600]);
    expect(backoffMs(20)).toBe(30_000);
  });
});

describe('postWithRetry', () => {
  it('returns a 2xx without sleeping', async () => {
    const { sink, post, sleep } = sinkOf([{ status: 202 }]);
    expect(await postWithRetry(sink, 'u', '{}', OPTS)).toEqual({ status: 202 });
    expect(post).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('retries 5xx and network failure with doubling backoff', async () => {
    const { sink, post, sleep } = sinkOf([{ status: 503 }, new Error('offline'), { status: 202 }]);
    expect((await postWithRetry(sink, 'u', '{}', OPTS)).status).toBe(202);
    expect(post).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([200, 400]);
  });

  it('waits out a 429 Retry-After, defaulting to one second', async () => {
    const { sink, sleep } = sinkOf([{ status: 429, retryAfterMs: 2500 }, { status: 429 }, { status: 202 }]);
    await postWithRetry(sink, 'u', '{}', OPTS);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2500, 1000]);
  });

  it('does not retry a 4xx, and hands a 413 back to the caller', async () => {
    const { sink, post } = sinkOf([{ status: 413 }]);
    expect((await postWithRetry(sink, 'u', '{}', OPTS)).status).toBe(413);
    expect(post).toHaveBeenCalledTimes(1);
    const bad = sinkOf([{ status: 400 }]);
    expect((await postWithRetry(bad.sink, 'u', '{}', OPTS)).status).toBe(400);
    expect(bad.post).toHaveBeenCalledTimes(1);
  });

  it('gives up after MAX_ATTEMPTS retries and returns the last result', async () => {
    const { sink, post } = sinkOf(Array.from({ length: 20 }, () => ({ status: 500 })));
    expect((await postWithRetry(sink, 'u', '{}', OPTS)).status).toBe(500);
    expect(post).toHaveBeenCalledTimes(MAX_ATTEMPTS + 1);
  });
});

describe('createFetchSink', () => {
  it('posts JSON with the given headers and reads status and Retry-After', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({ 'retry-after': '4' }),
    });
    const sink = createFetchSink({ fetchFn: fetchFn as never, headers: { Authorization: 'Bearer k' }, credentials: 'omit' });
    const result = await sink.post('https://x.test/events', '[1]', { keepalive: true, gzip: false });
    expect(result).toEqual({ status: 429, retryAfterMs: 4000 });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('https://x.test/events');
    expect(init).toMatchObject({ method: 'POST', body: '[1]', keepalive: true, credentials: 'omit' });
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer k' });
  });

  it('marks a gzip body and tolerates a fetch stand-in that only has `ok`', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });
    const sink = createFetchSink({ fetchFn: fetchFn as never });
    const result = await sink.post('u', new ArrayBuffer(2), { keepalive: false, gzip: true });
    expect(result.status).toBe(200);
    expect(fetchFn.mock.calls[0]![1].headers['Content-Encoding']).toBe('gzip');
    expect('credentials' in fetchFn.mock.calls[0]![1]).toBe(false);
  });

  it('reports status 0 when there is no fetch at all', async () => {
    vi.stubGlobal('fetch', undefined);
    expect(await createFetchSink().post('u', '{}', OPTS)).toEqual({ status: 0 });
  });
});

describe('postJson', () => {
  it('sets no keepalive unless asked', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    await postJson(fetchFn as never, 'u', '{}', { headers: { Authorization: 'Bearer k' } });
    expect('keepalive' in fetchFn.mock.calls[0]![1]).toBe(false);
    expect(fetchFn.mock.calls[0]![1].headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer k' });
  });
});

describe('assertDelivered', () => {
  it('passes a 2xx and throws a DeliveryError carrying the status otherwise', () => {
    expect(() => assertDelivered({ status: 204 })).not.toThrow();
    expect(() => assertDelivered({ status: 503 })).toThrow(DeliveryError);
    try {
      assertDelivered({ status: 0 });
    } catch (error) {
      expect((error as DeliveryError).status).toBe(0);
    }
  });
});

describe('sendBeaconJson', () => {
  it('is false when the page has no sendBeacon', () => {
    vi.stubGlobal('navigator', {});
    expect(sendBeaconJson('u', '{}')).toBe(false);
  });

  it('queues a JSON blob when it does', () => {
    const sendBeacon = vi.fn().mockReturnValue(true);
    vi.stubGlobal('navigator', { sendBeacon });
    expect(sendBeaconJson('https://x.test/events?key=k', '[1]')).toBe(true);
    const [url, blob] = sendBeacon.mock.calls[0]!;
    expect(url).toBe('https://x.test/events?key=k');
    expect((blob as Blob).type).toBe('application/json');
  });
});
