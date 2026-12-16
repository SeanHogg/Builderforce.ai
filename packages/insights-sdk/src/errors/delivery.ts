/**
 * How the error client's batches leave: the shared write outbox queues them
 * (batch at `maxBatch`, or `flushIntervalMs` after the first, one send in flight,
 * a bounded backlog) and the shared transport puts each batch on the wire.
 *
 * A batch the transport could not deliver — its retries with backoff and any 429
 * `Retry-After` wait are spent — is not dropped and not re-queued at once: the
 * outbox keeps it and tries again on its own exponential backoff. A 4xx the
 * server refused outright is dropped (repeating it changes nothing) — including the
 * 402 `error_events_cap_reached` quota stop: the workspace's monthly error-event
 * allowance is used, so the batch is not retried or backed off (429 stays a throttle).
 */

import { createOutbox } from '@builderforce/write-outbox';
import {
  assertDelivered,
  DeliveryError,
  postWithRetry,
  sendBeaconJson,
  type BatchSink,
} from '../shared/transport';
import { unrefScheduler } from '../shared/timers';
import { beaconUrl, eventsSink, eventsUrl } from './core';
import type { NormalizedErrorEvent, QualityClientOptions } from './types';

export interface ErrorQueue {
  enqueue(event: NormalizedErrorEvent): void;
  /** Send what is queued now; `final` = the page is going away. */
  flush(final?: boolean): Promise<void>;
  close(): void;
}

export interface ErrorQueueOptions {
  maxBatch: number;
  flushIntervalMs: number;
}

const LANE = 'errors';
/** Unsent events kept while the ingest is unreachable, in batches of `maxBatch`. */
const BACKLOG_BATCHES = 5;

export function createErrorQueue(
  opts: QualityClientOptions,
  queue: ErrorQueueOptions,
  sink: BatchSink = eventsSink(opts),
): ErrorQueue {
  const url = eventsUrl(opts);

  const sendFinal = async (json: string): Promise<void> => {
    // The page is going away: one keepalive request, no waiting out backoff; sendBeacon if that fails.
    const res = await sink.post(url, json, { keepalive: true, gzip: false }).catch(() => ({ status: 0 }));
    if (res.status >= 200 && res.status < 300) return;
    if (sendBeaconJson(beaconUrl(opts), json)) return;
    throw new DeliveryError(res.status);
  };

  const outbox = createOutbox<NormalizedErrorEvent, string>({
    maxItems: queue.maxBatch,
    maxWaitMs: queue.flushIntervalMs,
    maxEntries: queue.maxBatch * BACKLOG_BATCHES,
    work: 'telemetry',
    retry: {},
    // The batch-wait and retry timers must not keep a Node process alive.
    scheduler: unrefScheduler,
    send: async (_lane, events, ctx) => {
      const json = JSON.stringify(events);
      if (ctx.final) return sendFinal(json);
      assertDelivered(await postWithRetry(sink, url, json, { keepalive: true, gzip: false }));
    },
  });

  return {
    enqueue: (event) => void outbox.enqueue(LANE, event),
    flush: (final = false) => outbox.flush(LANE, { final }),
    close: () => outbox.close(),
  };
}
