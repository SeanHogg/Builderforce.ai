/**
 * A pack's push to the linked project (PRD 40 OD-2; PRD 41 A7): the shared install (`pushPortablePack`, agent-tools — THE
 * writer the linked review uses, the replica pump) with the editor's stricter contract, because the person is waiting for it:
 *
 *   - 401/403 stop it at once (the existing 403 handling shows the refusal);
 *   - three transient failures in a row stop it (`PackUploadUnreachable`, the caller offers Retry);
 *   - ANY failure means the pack is not fully on the project: `PackUploadIncomplete`, never
 *     a success.
 *
 * Progress counts SOURCES (the pack's files): the parts of the one pack sent, scaled to them. No vscode import: tested directly.
 */

import { PACK_TRANSIENT_STREAK, pushPortablePack, type FirstSyncCounts, type PortableKnowledgePack } from "@builderforce/agent-tools/knowledge";
import { KnowledgeApiError, type KnowledgeClient } from "@builderforce/knowledge-client";

export { PACK_TRANSIENT_STREAK };

/** The server could not be reached (or kept rate limiting) three times in a row. */
export class PackUploadUnreachable extends Error {
  constructor() { super("pack upload: the server could not be reached"); this.name = "PackUploadUnreachable"; }
}

/** Some of the pack was skipped (too large) or refused: what is on the project is incomplete. */
export class PackUploadIncomplete extends Error {
  constructor(readonly items: number) { super(`pack upload: ${items} item(s) skipped or refused`); this.name = "PackUploadIncomplete"; }
}

/** Undefined when `signal` aborted (cancelled). */
export async function pushPack(
  pack: PortableKnowledgePack,
  client: KnowledgeClient,
  signal: AbortSignal,
  onProgress: (sourcesDone: number, sources: number) => void,
  /** Injected for tests: how a wait between retries passes. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>,
): Promise<FirstSyncCounts | undefined> {
  const { counts, state } = await pushPortablePack({ pack, client, signal, onProgress, ...(sleep ? { sleep } : {}) });
  if (signal.aborted) return undefined;
  if (state.paused === "auth") throw new KnowledgeApiError(state.pausedStatus ?? 403, "forbidden", "knowledge API refused the upload");
  if (state.paused === "unreachable") throw new PackUploadUnreachable();
  const refused = state.failed.filter((f) => f.status === 403 || f.status === 401)[0];
  if (refused) throw new KnowledgeApiError(refused.status ?? 403, "forbidden", refused.reason);
  // A portable pack has no review to answer a held-back file, so one the pump held back (no extracted body) is as incomplete as a refused one.
  const incomplete = state.failed.length + (state.awaitingReview ?? 0);
  if (incomplete > 0) throw new PackUploadIncomplete(incomplete);
  return counts;
}
