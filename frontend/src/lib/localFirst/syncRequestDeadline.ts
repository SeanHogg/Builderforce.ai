import type { HttpSyncFetch, HttpSyncRequest, HttpSyncResponse } from '@builderforce/local-first';
import { withTimeout } from '../withTimeout';

/** What any sync request has to be answered in, ms. */
export const SYNC_ANSWER_MS = 30_000;
/** A slow line still sends this much of the body in a millisecond (256 kbit/s), so a large batch gets the time it takes. */
const SLOWEST_BYTES_PER_MS = 32;

/** How long a request with this body may take. */
export const syncRequestMs = (body: string): number => SYNC_ANSWER_MS + body.length / SLOWEST_BYTES_PER_MS;

/** The whole answer, its body included: a body that stops half way is as much a request without an answer as no answer at all. */
async function answered(send: HttpSyncFetch, url: string, init: HttpSyncRequest): Promise<HttpSyncResponse> {
  const response = await send(url, init);
  let read: () => Promise<unknown>;
  try {
    const body = await response.json();
    read = async () => body;
  } catch (error) {
    if (init.signal?.aborted) throw error;
    // The reader of the answer words a body that is no JSON.
    read = async () => { throw error; };
  }
  return { ok: response.ok, status: response.status, json: read, ...(response.headers ? { headers: response.headers } : {}) };
}

/**
 * Sync requests with an end: one without an answer in time is cancelled and fails with a `TimeoutError`, so the round ends and the
 * next one sends the same events again (the server answers `duplicate` for those it has).
 */
export function withRequestDeadline(send: HttpSyncFetch): HttpSyncFetch {
  return async (url, init) => {
    const request = new AbortController();
    const cancel = () => request.abort(init.signal?.reason);
    if (init.signal?.aborted) cancel();
    else init.signal?.addEventListener('abort', cancel, { once: true });
    try {
      return await withTimeout(answered(send, url, { ...init, signal: request.signal }), syncRequestMs(init.body));
    } catch (error) {
      request.abort(error);
      throw error;
    } finally {
      init.signal?.removeEventListener('abort', cancel);
    }
  };
}
