/** Source-agnostic helpers shared by the browser and Node entrypoints. */

import { normalizeEndpoint } from '../shared/endpoint';
import { parseStack } from '../shared/stack';
import { createFetchSink, type BatchSink } from '../shared/transport';
import type { CaptureContext, NormalizedErrorEvent, QualityClientOptions } from './types';

/** Build a canonical event from an Error (or any thrown value) + options/context. */
export function toEvent(
  err: unknown,
  opts: QualityClientOptions,
  ctx: CaptureContext = {},
  defaultUrl?: string | null,
): NormalizedErrorEvent {
  const e = err instanceof Error ? err : undefined;
  const message = e?.message ?? (typeof err === 'string' ? err : String(err));
  const type = e?.name ?? (typeof err === 'object' && err && 'name' in err ? String((err as { name: unknown }).name) : 'Error');
  return {
    type: type || 'Error',
    message: message || 'Unknown error',
    stack: parseStack(e?.stack) ?? e?.stack ?? null,
    level: ctx.level ?? 'error',
    timestamp: new Date().toISOString(),
    release: opts.release ?? null,
    environment: opts.environment ?? null,
    url: ctx.url ?? defaultUrl ?? null,
    userKey: ctx.userKey ?? opts.userKey ?? null,
    tags: ctx.tags,
    context: ctx.context,
    source: 'native',
  };
}

/** `${endpoint}/events` — where a batch of events is POSTed. */
export function eventsUrl(opts: QualityClientOptions): string {
  return `${normalizeEndpoint(opts.endpoint)}/events`;
}

/** The same URL with the key in the query, for `sendBeacon` (it cannot set a header). */
export function beaconUrl(opts: QualityClientOptions): string {
  return `${eventsUrl(opts)}?key=${encodeURIComponent(opts.key)}`;
}

/** The sink that POSTs to the ingest with the bearer key (and the caller's injected fetch). */
export function eventsSink(opts: QualityClientOptions): BatchSink {
  return createFetchSink({ fetchFn: opts.fetchFn, headers: { Authorization: `Bearer ${opts.key}` } });
}

/** POST a batch of events to `${endpoint}/events`, once. Resolves false on failure (never throws). */
export async function postEvents(
  opts: QualityClientOptions,
  events: NormalizedErrorEvent[],
): Promise<boolean> {
  if (events.length === 0) return true;
  try {
    const res = await eventsSink(opts).post(eventsUrl(opts), JSON.stringify(events), { keepalive: true, gzip: false });
    return res.status >= 200 && res.status < 300;
  } catch {
    return false;
  }
}
