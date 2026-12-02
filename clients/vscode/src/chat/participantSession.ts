/**
 * The reading the BuilderForce chat turn makes of the editor's chat session, kept apart
 * from the turn (`builderforceTurn.ts`): which Brain chat a session already is.
 */

import * as vscode from "vscode";

/**
 * The most recent value a prior response turn stashed in its `result.metadata` (the Chat
 * Participant API's per-session state channel — there is no stable session id in the
 * stable API). `read` picks the value out of one turn's metadata, or answers undefined.
 */
function latestResultMetadata<T>(
  history: readonly vscode.ChatRequestTurn[] | readonly unknown[],
  read: (metadata: Record<string, unknown>) => T | undefined,
): T | undefined {
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn instanceof vscode.ChatResponseTurn) {
      const metadata = turn.result?.metadata as Record<string, unknown> | undefined;
      const value = metadata ? read(metadata) : undefined;
      if (value !== undefined) return value;
    }
  }
  return undefined;
}

/**
 * Recover the session's Brain chat id from the native chat history: it is stashed in
 * every prior response turn's `result.metadata.brainChatId`. The most recent one wins.
 * Returns undefined on the first turn of a session.
 */
export function priorBrainChatId(history: readonly vscode.ChatRequestTurn[] | readonly unknown[]): number | undefined {
  return latestResultMetadata(history, (m) => (typeof m.brainChatId === "number" ? m.brainChatId : undefined));
}

/**
 * Recover the session's ACP runtime session id (the `acp` agent-runtime transport) the same
 * way: stashed in `result.metadata.acpSessionId`. Undefined on the first turn of a session.
 */
export function priorAcpSessionId(history: readonly vscode.ChatRequestTurn[] | readonly unknown[]): string | undefined {
  return latestResultMetadata(history, (m) => (typeof m.acpSessionId === "string" ? m.acpSessionId : undefined));
}
