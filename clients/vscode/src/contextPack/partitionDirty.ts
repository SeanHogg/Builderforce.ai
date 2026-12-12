/**
 * Which uncommitted files are the chat's OWN work. Split from `checkoutState.ts` (which needs
 * `vscode`) so the rule is pure.
 *
 * The host knows the files a chat's earlier runs changed from its local change-set records
 * (`chat/chatChangedFiles.ts` — `readLocalChatChangedFiles`, repo-relative paths). A dirty path in
 * that set is the chat's own work, not "already in the working tree before this run": the pack must
 * not tell "now commit and push" to leave them alone.
 */

import { DIRTY_FILES_SHOWN } from "./renderContextPack";

/** A path as compared: forward slashes, no leading "./". */
export function normalizeDirtyPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "");
}

export interface PartitionedDirty {
  /** Uncommitted files NOT touched by this chat's earlier runs, capped at {@link DIRTY_FILES_SHOWN}. */
  dirty: string[];
  dirtyTotal: number;
  /** Uncommitted files this chat's earlier runs changed, capped at {@link DIRTY_FILES_SHOWN}. */
  chatDirty: string[];
  chatDirtyTotal: number;
}

/** Split a checkout's uncommitted paths into pre-existing ones and this chat's own. */
export function partitionDirty(paths: readonly string[], chatTouched: readonly string[] | undefined): PartitionedDirty {
  const touched = new Set((chatTouched ?? []).map(normalizeDirtyPath));
  const own: string[] = [];
  const rest: string[] = [];
  for (const p of paths) (touched.has(normalizeDirtyPath(p)) ? own : rest).push(p);
  return {
    dirty: rest.slice(0, DIRTY_FILES_SHOWN),
    dirtyTotal: rest.length,
    chatDirty: own.slice(0, DIRTY_FILES_SHOWN),
    chatDirtyTotal: own.length,
  };
}
