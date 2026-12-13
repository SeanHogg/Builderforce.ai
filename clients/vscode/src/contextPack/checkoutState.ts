/**
 * Git state per top-level checkout for the context pack (PRD 35 E2): branch,
 * ahead/behind and the uncommitted files — clean checkouts included, because "which
 * branch is each repo on" is the question a multi-repo planner asks first.
 *
 * Reads the built-in Git extension through `gitApi.ts` (no process spawn); a host
 * without it falls back to the pending-change set (`gitChanges.ts`), which lists dirty
 * checkouts only.
 */

import * as vscode from "vscode";
import { getGitApi } from "../git/gitApi";
import { collectRepoChanges, contains, repoName } from "../git/gitChangeModel";
import { detectPendingChanges } from "../git/gitChanges";
import { partitionDirty } from "./partitionDirty";
import { runChangeSetRepoKey } from "../run/changeSetRecords";
import type { ContextPackRepo } from "./renderContextPack";

function workspaceFolders(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
}

/** Every checkout in the workspace, as the pack lists it. [] when git is unavailable. */
export async function readCheckoutState(chatTouched?: readonly string[]): Promise<ContextPackRepo[]> {
  const folders = workspaceFolders();
  if (folders.length === 0) return [];
  const api = await getGitApi();
  if (api) {
    return api.repositories
      .filter((repo) => folders.some((f) => contains(repo.rootUri.fsPath, f) || contains(f, repo.rootUri.fsPath)))
      .map((repo) => {
        const changes = collectRepoChanges(repo);
        const head = repo.state.HEAD;
        return {
          repo: repoName(repo.rootUri.fsPath),
          ...(head?.name ? { branch: head.name } : {}),
          ...(head?.ahead ? { ahead: head.ahead } : {}),
          ...(head?.behind ? { behind: head.behind } : {}),
          ...dirtyFields(changes.map((c) => c.relativePath), chatTouched, repo.rootUri.fsPath),
        };
      });
  }
  const set = await detectPendingChanges();
  return set.repos.map((r) => ({
    repo: r.name,
    ...(r.branch ? { branch: r.branch } : {}),
    ...dirtyFields(r.changes.map((c) => c.relativePath), chatTouched, r.root),
  }));
}

/** The pack's dirty fields: pre-existing files apart from the ones this chat's earlier runs changed. */
function dirtyFields(paths: readonly string[], chatTouched: readonly string[] | undefined, repoRoot: string): Pick<ContextPackRepo, "dirty" | "dirtyTotal" | "chatDirty" | "chatDirtyTotal"> {
  // The touched set is repo-qualified (`runChatTouchedPaths.ts`): a same-named file in another checkout is not this chat's.
  const p = partitionDirty(paths, chatTouched, runChangeSetRepoKey(repoRoot));
  return {
    dirty: p.dirty,
    dirtyTotal: p.dirtyTotal,
    ...(p.chatDirtyTotal > 0 ? { chatDirty: p.chatDirty, chatDirtyTotal: p.chatDirtyTotal } : {}),
  };
}
