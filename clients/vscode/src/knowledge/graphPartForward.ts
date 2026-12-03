/**
 * How a view load's graph parts reach the webview without the host holding them (AE-G077 Phase 4, `graphWorker.ts`): each part the
 * worker posts goes straight to a {@link PartSink} (the webview's post), and when the sink returns the post's promise the build
 * WAITS for it before it answers, so the head never overtakes its parts and a part the webview did not take fails the load instead of
 * vanishing. The host keeps only the promises of the posts in flight, never the parts themselves.
 *
 * Pure: the build's failure path is a callback, so nothing here imports the worker pool.
 */

import { postBounded, type TransferPart } from "../workers/boundedTransfer";

/**
 * Where a view load's parts go as they arrive. It may return the post's promise (the webview taking the part): the build then
 * waits for it before it answers, and a part that throws or is refused (`false`) ends the build instead of being dropped.
 */
export type PartSink = (part: TransferPart) => void | PromiseLike<unknown>;

const NOT_DELIVERED = "graph_part_not_delivered: the webview did not take a graph part";

/**
 * Hands one part to `sink`. A throw, a rejected post or a refused one (`false`) is told to `fail` (the build ends); a post still in
 * flight is tracked in `posting` until it settles.
 */
export function forwardPart(sink: PartSink, part: TransferPart, posting: Set<Promise<unknown>>, fail: (error: Error) => void): void {
  const failWith = (error: unknown): void => fail(error instanceof Error ? error : new Error(`graph_part_not_delivered: ${String(error)}`));
  try {
    const posted = sink(part);
    if (posted === undefined || posted === null || typeof (posted as PromiseLike<unknown>).then !== "function") return;
    const tracked: Promise<unknown> = Promise.resolve(posted)
      .then((delivered) => { if (delivered === false) failWith(new Error(NOT_DELIVERED)); }, failWith)
      .finally(() => { posting.delete(tracked); });
    posting.add(tracked);
  } catch (error) {
    failWith(error);
  }
}

/** {@link postBounded} to a sink that may return the post's promise: resolves the head once every part was taken (a refused one fails). */
export async function postAwaiting<T>(sink: PartSink, value: T, arrays: readonly string[]): Promise<T> {
  const pending: PromiseLike<unknown>[] = [];
  const head = postBounded((part) => { const posted = sink(part); if (posted) pending.push(posted); }, value, arrays);
  if ((await Promise.all(pending)).some((delivered) => delivered === false)) throw new Error(NOT_DELIVERED);
  return head;
}
