// @vitest-environment jsdom
/** A sync request always ends, so the work it carries is sent again rather than waited for. */
import { createMemoryLocalFirstStore, createPlatformPolicy, type EntityDestination, type HttpSyncFetch, type HttpSyncRequest } from '@builderforce/local-first';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimeoutError } from '../withTimeout';
import { SYNC_ANSWER_MS, syncRequestMs, withRequestDeadline } from './syncRequestDeadline';
import { createWebSyncDriver } from './webSyncDriver';

afterEach(() => vi.useRealTimers());

const request = (over: Partial<HttpSyncRequest> = {}): HttpSyncRequest => ({ method: 'POST', headers: {}, body: '{}', ...over });
/** Never answers; says when it was cancelled, as `fetch` does. */
const silent = () => {
  const seen: { signal?: AbortSignal } = {};
  const fetch: HttpSyncFetch = (_url, init) => new Promise((_resolve, reject) => {
    seen.signal = init.signal;
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  });
  return { seen, fetch };
};

describe('withRequestDeadline', () => {
  it('hands on an answer that comes in time, body, status and headers', async () => {
    const headers = { get: () => '9' };
    const answer = await withRequestDeadline(async () => ({ ok: false, status: 503, headers, json: async () => ({ error: 'busy' }) }))('u', request());
    expect(answer).toMatchObject({ ok: false, status: 503, headers });
    expect(await answer.json()).toEqual({ error: 'busy' });
  });

  it('leaves a body that is no JSON to whoever reads it', async () => {
    const answer = await withRequestDeadline(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('no json'); } }))('u', request());
    await expect(answer.json()).rejects.toThrow('no json');
  });

  it.each([
    ['there is no answer', () => silent().fetch],
    ['the body stops half way', (): HttpSyncFetch => async () => ({ ok: true, status: 200, json: () => new Promise(() => undefined) })],
  ])('regression: ends a request when %s', async (_when, build) => {
    vi.useFakeTimers();
    const ended = expect(withRequestDeadline(build())('u', request())).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(syncRequestMs('{}'));
    await ended;
  });

  it('cancels the request itself, and passes on a cancel of the round', async () => {
    vi.useFakeTimers();
    const late = silent();
    const ended = expect(withRequestDeadline(late.fetch)('u', request())).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(syncRequestMs('{}'));
    await ended;
    expect(late.seen.signal?.aborted).toBe(true);

    const round = new AbortController(), lost = new Error('lease lost');
    const cancelled = expect(withRequestDeadline(silent().fetch)('u', request({ signal: round.signal }))).rejects.toBe(lost);
    round.abort(lost);
    await cancelled;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives a large batch the time a slow line needs', () => {
    expect(syncRequestMs('')).toBe(SYNC_ANSWER_MS);
    expect(syncRequestMs('x'.repeat(3_200_000))).toBe(SYNC_ANSWER_MS + 100_000);
  });
});

it('regression: a push nobody answers ends the round as waiting, and the next round sends the work again', async () => {
  const destination: EntityDestination = { kind: 'bound', tenantId: 't' };
  const at = '2026-12-30T12:00:00.000Z';
  const store = createMemoryLocalFirstStore();
  await store.transact((tx) => tx.append({
    idempotencyKey: 'project:1:v1', clientEntityId: crypto.randomUUID(), entityType: 'project', operation: 'create',
    schemaVersion: 1, occurredAt: at, dependsOn: [], destination, payload: { name: 'p' },
  }));
  const quiet = silent(), report = vi.fn();
  let calls = 0, clock = 0;
  const driver = createWebSyncDriver({
    store, deviceId: `d-${crypto.randomUUID()}`, destination: () => destination, policy: createPlatformPolicy({ synchronize: true }),
    baseUrl: 'https://api.example', headers: {}, events: new EventTarget(), report, now: () => clock,
    fetch: async (url, init) => {
      calls += 1;
      if (calls === 1) return quiet.fetch(url, init);
      const { events } = JSON.parse(init.body) as { events: { eventId: string }[] };
      return { ok: true, status: 200, json: async () => ({ receipts: events.map(({ eventId }) => ({ eventId, status: 'duplicate', receivedAt: at, serverVersion: 1 })) }) };
    },
  });
  vi.useFakeTimers();
  const first = driver.syncNow();
  await vi.waitFor(() => expect(calls).toBe(1));
  await vi.advanceTimersByTimeAsync(2 * SYNC_ANSWER_MS);
  expect(await first).toMatchObject({ state: 'held', pending: 1 });
  expect(report).not.toHaveBeenCalled();
  clock = 60_000;
  expect(await driver.syncNow()).toMatchObject({ state: 'idle', pending: 0 });
  expect(calls).toBe(2);
});
