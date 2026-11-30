/**
 * The editor behind {@link ReviewSchedule}: the workspace folders as roots, a file-system watcher on the repository's
 * HEAD and branch refs, the HEAD sha, the running-review check, and a review run through the host's own review
 * sessions. Created once at activation; the Knowledge bridge reads and writes a root's choice through
 * {@link activeReviewSchedule}.
 */

import * as vscode from "vscode";
import { recentCommits } from "@builderforce/agent-tools/node-git-history";
import { reportExtensionError } from "../../diagnostics/errorReporter";
import { isRootReviewing } from "../knowledgeReplica";
import type { KnowledgeReviewSessions } from "../knowledgeReviewSessions";
import { rootById, rootForPath } from "../knowledgeRoots";
import { workspaceFolders } from "../knowledgeService";
import { hostMemento } from "../knowledgeSyncStatus";
import { pendingUnder } from "../knowledgeLive";
import { gitDirsOf } from "./gitDirs";
import { ReviewSchedule, type ScheduleDiagnostics, type ScheduleRoot } from "./reviewSchedule";

/** What moves when a commit lands, in the repository's own git dir: HEAD itself and its reflog (appended on every commit). */
export const HEAD_GLOB = "{HEAD,logs/HEAD}";
/** ...and, in the shared (common) git dir, the branch refs. */
export const REFS_GLOB = "refs/heads/**";

const report = (error: unknown, operation: string): void => { void reportExtensionError(error, { operation }); };

/** Watches `pattern` under `dir` (a git dir: it may be outside the workspace). */
function watchIn(dir: string, pattern: string, onChange: () => void): vscode.Disposable {
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(dir), pattern));
  const subscriptions = [watcher.onDidCreate(onChange), watcher.onDidChange(onChange), watcher.onDidDelete(onChange)];
  return { dispose: () => { for (const s of subscriptions) s.dispose(); watcher.dispose(); } };
}

/** Watches the root's repository for a commit, wherever git keeps it; `repository` settles false when the root is in none. */
function watchCommits(rootPath: string, onChange: () => void): { dispose(): void; repository: Promise<boolean> } {
  const watchers: vscode.Disposable[] = [];
  let disposed = false;
  const repository = gitDirsOf(rootPath, (error) => report(error, "review schedule: find git dir")).then((dirs) => {
    if (!dirs) return false;
    if (!disposed) watchers.push(watchIn(dirs.gitDir, HEAD_GLOB, onChange), watchIn(dirs.commonDir, REFS_GLOB, onChange));
    return true;
  });
  return { repository, dispose: () => { disposed = true; for (const w of watchers) w.dispose(); } };
}

let active: ReviewSchedule | undefined;

/** The schedule this host runs; undefined before activation. */
export const activeReviewSchedule = (): ReviewSchedule | undefined => active;

/** Copy diagnostics' schedule section for a root: its state, `{ active: false }` when no schedule runs in this window, nothing when no root was viewed. */
export const scheduleDiagnosticsOf = (rootId: string | undefined): ScheduleDiagnostics | { active: false } | undefined =>
  rootId ? (active?.diagnostics(rootId) ?? { active: false }) : undefined;

const workspaceRoots = (): ScheduleRoot[] => {
  const folders = workspaceFolders();
  return folders.flatMap((f) => {
    const root = rootForPath(f.path, folders);
    return root ? [{ rootId: root.rootId, rootPath: root.rootPath }] : [];
  });
};

/** Starts the schedule for the workspace; the returned disposable stops it. `sessions` runs the reviews (its own, with no panel). */
export function startReviewSchedule(sessions: KnowledgeReviewSessions): vscode.Disposable {
  const schedule = new ReviewSchedule({
    memento: hostMemento,
    roots: workspaceRoots,
    resolveRoot: (rootId) => {
      const root = rootById(rootId, workspaceFolders());
      return root ? { rootId: root.rootId, rootPath: root.rootPath } : undefined;
    },
    trusted: () => vscode.workspace.isTrusted,
    watchCommits,
    hasPending: async (rootPath) => (await pendingUnder({ rootPath })).length > 0,
    head: async (rootPath) => (await recentCommits(rootPath, 1))[0]?.sha,
    isReviewing: isRootReviewing,
    review: (rootId, force) => sessions.runUnattended(rootId, force),
    report,
  });
  active = schedule;
  schedule.refresh();
  const folders = vscode.workspace.onDidChangeWorkspaceFolders(() => schedule.refresh());
  // Nothing was armed while the workspace was untrusted: granting trust arms every saved choice.
  const trust = vscode.workspace.onDidGrantWorkspaceTrust(() => schedule.refresh());
  return {
    dispose: () => {
      folders.dispose();
      trust.dispose();
      schedule.dispose();
      if (active === schedule) active = undefined;
    },
  };
}
