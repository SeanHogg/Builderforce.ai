/**
 * The person's Auto switch (auto-approve tool actions), ONE host-side value per ROOT chat.
 *
 * The panel's switch is a fact about the CONVERSATION, not about one run: a Brain run, every
 * sub-agent it dispatched (a clone or a local ACP agent) and the next turn all obey it. So it is
 * kept here, keyed by the chat the tree lives in, and every run reads it LIVE at each approval
 * (`of`) instead of capturing the value when it started. A run's own start value is only the
 * fallback for a chat whose switch the panel never announced. No `vscode` import.
 */

import { savedChatOf, type RunLineage } from "@seanhogg/builderforce-brain-embedded";

export interface AutoApproveState {
  /** The panel flipped (or announced) the switch of the tree rooted at this chat. */
  set(rootChatId: number, on: boolean): void;
  /** The switch of the tree rooted at this chat right now; `fallback` when nothing was ever said for it. */
  of(rootChatId: number, fallback?: boolean): boolean;
  /** The switch for a run key: its own chat's, or - a sub-agent's - its owner tree's root. */
  forRun(runKey: number, lineage: RunLineage | undefined, fallback?: boolean): boolean;
}

export function createAutoApproveState(): AutoApproveState {
  const byRoot = new Map<number, boolean>();
  const of = (rootChatId: number, fallback = false): boolean => byRoot.get(rootChatId) ?? fallback;
  return {
    set: (rootChatId, on) => void byRoot.set(rootChatId, on),
    of,
    forRun: (runKey, lineage, fallback) => of(savedChatOf(runKey, lineage), fallback),
  };
}

/** The extension host's one state: the run host, the child host and the local-agent runner all read it. */
export const hostAutoApprove: AutoApproveState = createAutoApproveState();
