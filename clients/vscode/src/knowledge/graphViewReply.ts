/**
 * The worker's answer to a view load that carries a graph, in the order that keeps the disk off the view's critical path
 * (AE-G077 Phase 4): the graph's bounded parts, then `done` with the head and summary, and only THEN the last-seen write, whose
 * outcome follows as its own `lastSeenReport` message. The caller does not wait for the write, so the next build is not held behind
 * it either (the write is a delta after the first, and serialises in slices that release the thread).
 *
 * Runs inside the graph worker: never imports `vscode`.
 */

import { postBounded } from "../workers/boundedTransfer";
import { messageOf } from "../shared/messageOf";
import type { GraphWorkerReply } from "./graphBuildProtocol";
import type { ViewBuilt } from "./graphBuildJob";

/**
 * Sends `built` as parts then `done`, synchronously (a result past the transfer budget throws from `postBounded`, before `done`, and
 * nothing is written then: the view never got this graph). Returns the pending last-seen write — resolved once its report is sent,
 * and never rejected (a write that failed is reported as an `error` outcome) — for the caller to leave running.
 */
export function replyViewBuilt(send: (reply: GraphWorkerReply) => void, id: number, built: ViewBuilt, arrays: readonly string[]): Promise<void> {
  send({ type: "done", id, result: postBounded(send, built.graph, arrays), summary: built.summary });
  if (!built.writeLastSeen) return Promise.resolve();
  return built.writeLastSeen().then(
    (report) => { send({ type: "lastSeenReport", id, report }); },
    (error: unknown) => { send({ type: "lastSeenReport", id, report: { outcome: "error", bytes: 0, ms: 0, error: messageOf(error) } }); },
  );
}
