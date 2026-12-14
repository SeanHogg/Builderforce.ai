/**
 * The Knowledge view's time slider and changed set (PRD 38, Option B+ Contract 4,
 * `history`): the last commits of a root with the files each one touched, as node refs.
 *
 * The git read is agent-tools' ONE git wrapper (`recentCommits`, `node-git-history.ts`);
 * paths are root-relative and map to refs with the scheme the code pack uses
 * (`srcRef(rootId, path)`, see agent-tools `codeNodes.ts`). Not a git work tree, or git
 * failing: no commits, never a throw.
 */

import { recentCommits, type GitHistoryOptions } from "@builderforce/agent-tools/node-git-history";
import { historyOf } from "@builderforce/agent-tools/knowledge";
import type { KnowledgeHistoryResult } from "./knowledgeProtocol";

export { historyOf };

/** Commits the slider shows. */
export const HISTORY_COMMITS = 20;
/** The last {@link HISTORY_COMMITS} commits of the folder at `rootPath`, refs under `rootId`. */
export async function rootHistory(rootPath: string, rootId: string, options: GitHistoryOptions = {}): Promise<KnowledgeHistoryResult> {
  return { commits: historyOf(await recentCommits(rootPath, HISTORY_COMMITS, options), rootId) };
}
