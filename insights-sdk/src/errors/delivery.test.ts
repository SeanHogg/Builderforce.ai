import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QualityClient } from './index';
import { MAX_ATTEMPTS } from '../shared/transport';

const base = {
  key: 'bfq_test',
  endpoint: 'https://api.example.com/api/quality-ingest',
  autoCapture: false as const,
  framePreview: false as const,
  maxBatch: 100,
};

function reply(status: number, headers: Record<string, string> = {}) {
  return { ok: status >= 200 && status < 300, status, headers: new Headers(headers) };
}

/** A fetch that answers with `statuses` in order, then 202 forever. */
function scripted(statuses: Array<ReturnType<typeof reply>>) {
  return vi.fn(async () => statuses.shift() ?? reply(202));
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('error batch delivery', () => {
  it('regression: a failed batch is retried with backoff through the outbox, not re-queued immediately', async () => {
    const fetchFn = scripted([reply(503)]);
    const client = new QualityClient({ ...base, fetchFn: fetchFn as never });
    client.captureException(new Error('one'));
    const done = client.flush();

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    // The old client put the batch straight back in its buffer; now nothing is sent until the backoff has passed.
    await vi.advanceTimersByTimeAsync(199);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    await done;

    const bodies = fetchFn.mock.calls.map((call) => (call as unknown as [string, { body: string }])[1].body);
    expect(bodies[1]).toBe(bodies[0]);
    client.close();
  });

  it('regression: a batch that outlasts the transport retries stays queued and goes out on the outbox backoff', async () => {
    const fetchFn = scripted(Array.from({ length: MAX_ATTEMPTS + 1 }, () => reply(503)));
    const client = new QualityClient({ ...base, fetchFn: fetchFn as never });
    client.captureException(new Error('outage'));
    const done = client.flush();

    // 200 + 400 + 800 + 1600 + 3200 ms of transport backoff, then it gives up on this attempt.
    await vi.advanceTimersByTimeAsync(6_200);
    expect(fetchFn).toHaveBeenCalledTimes(MAX_ATTEMPTS + 1);
    await done;

    // Not dropped: the outbox retries it (1 s base, jittered) and the ingest, now up, takes it.
    await vi.advanceTimersByTimeAsync(1_300);
    expect(fetchFn).toHaveBeenCalledTimes(MAX_ATTEMPTS + 2);
    client.close();
  });

  it('regression: the errors client honours a 429 Retry-After', async () => {
    const fetchFn = scripted([reply(429, { 'retry-after': '3' })]);
    const client = new QualityClient({ ...base, fetchFn: fetchFn as never });
    client.captureMessage('throttled');
    const done = client.flush();

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    await done;
    client.close();
  });

  it('regression: a 402 error_events_cap_reached is a quota stop — dropped, never retried or backed off', async () => {
    // The monthly cap used to answer 429, which the transport waited out and retried; it is a plan
    // limit (402), and repeating a batch the plan refuses changes nothing until the month turns.
    const fetchFn = scripted([reply(402)]);
    const client = new QualityClient({ ...base, fetchFn: fetchFn as never });
    client.captureMessage('over the cap');
    await vi.advanceTimersByTimeAsync(0);
    const done = client.flush();
    await vi.advanceTimersByTimeAsync(120_000);
    await done;
    expect(fetchFn).toHaveBeenCalledTimes(1);
    client.close();
  });

  it('drops a batch the ingest refuses outright, without retrying it', async () => {
    const fetchFn = scripted([reply(400)]);
    const client = new QualityClient({ ...base, fetchFn: fetchFn as never });
    client.captureException(new Error('bad'));
    await vi.advanceTimersByTimeAsync(0);
    const done = client.flush();
    await vi.advanceTimersByTimeAsync(120_000);
    await done;
    expect(fetchFn).toHaveBeenCalledTimes(1);
    client.close();
  });

  it('keeps the wire: bearer key, JSON array body, <endpoint>/events', async () => {
    const fetchFn = scripted([]);
    const client = new QualityClient({ ...base, endpoint: `${base.endpoint}/`, fetchFn: fetchFn as never });
    client.captureException(new Error('wire'));
    await client.flush();
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('https://api.example.com/api/quality-ingest/events');
    expect(init.headers.Authorization).toBe('Bearer bfq_test');
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(init.body as string)[0]).toMatchObject({ message: 'wire', source: 'native' });
    client.close();
  });

  it('flushes on pagehide with a keepalive request, and falls back to sendBeacon with the key in the query', async () => {
    const sendBeacon = vi.fn().mockReturnValue(true);
    vi.stubGlobal('navigator', { sendBeacon });
    const fetchFn = vi.fn().mockRejectedValue(new Error('offline'));
    const client = new QualityClient({ ...base, autoCapture: true, fetchFn: fetchFn as never });
    client.captureException(new Error('leaving'));

    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].keepalive).toBe(true);
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon.mock.calls[0]![0]).toBe('https://api.example.com/api/quality-ingest/events?key=bfq_test');
    client.close();
  });
});
