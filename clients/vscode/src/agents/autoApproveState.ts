/**
 * The person's Auto switch (auto-approve tool actions), ONE host-side value per ROOT chat.
 *
 * The panel's switch is a fact about the CONVERSATION, not about one run: a Brain run, every
 * sub-agent it dispatched (a clone or a local ACP agent) and the next turn all obey it. So it is
 * kept here, keyed by the chat the tree lives in, and every run reads it LIVE at each approval
 * (`of`) instead of capturing the value when it started. A run's own start value is only the
 * fallback for a chat whose switch the panel never announced; a panel's run start (top-level,
 * not an audit) writes its switch here, so a reopened panel's word is the one that holds.
 * An entry goes when its chat is closed or deleted (`clear`), and the map is bounded (the
 * least recently said chat goes first), so it never grows with every chat the editor ever saw. No `vscode` import.
 */

import { savedChatOf, type RunLineage } from "@seanhogg/builderforce-brain-embedded";

/** The most chats whose switch is remembered. */
export const AUTO_APPROVE_MAX_CHATS = 256;

export interface AutoApproveState {
  /** The panel flipped (or announced) the switch of the tree rooted at this chat. */
  set(rootChatId: number, on: boolean): void;
  /** The switch of the tree rooted at this chat right now; `fallback` when nothing was ever said for it. */
  of(rootChatId: number, fallback?: boolean): boolean;
  /** The switch for a run key: its own chat's, or - a sub-agent's - its owner tree's root. */
  forRun(runKey: number, lineage: RunLineage | undefined, fallback?: boolean): boolean;
  /** The chat was closed or deleted: forget what was said for it. */
  clear(rootChatId: number): void;
}

export function createAutoApproveState(maxChats = AUTO_APPROVE_MAX_CHATS): AutoApproveState {
  const byRoot = new Map<number, boolean>();
  const of = (rootChatId: number, fallback = false): boolean => byRoot.get(rootChatId) ?? fallback;
  return {
    set(rootChatId, on) {
      // Re-inserted, so the Map's insertion order is "least recently said first".
      byRoot.delete(rootChatId);
      byRoot.set(rootChatId, on);
      while (byRoot.size > maxChats) {
        const oldest = byRoot.keys().next();
        if (oldest.done) break;
        byRoot.delete(oldest.value);
      }
    },
    of,
    forRun: (runKey, lineage, fallback) => of(savedChatOf(runKey, lineage), fallback),
    clear: (rootChatId) => void byRoot.delete(rootChatId),
  };
}

/** The extension host's one state: the run host, the child host and the local-agent runner all read it. */
export const hostAutoApprove: AutoApproveState = createAutoApproveState();
