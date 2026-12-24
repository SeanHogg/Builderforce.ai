/**
 * The editor run's knowledge RECALL port (OWN-G010, `BrainRunRequest.recall`) — the ONE path the
 * editor run's knowledge reaches the turn by (the pre-search hits block carries none): the SAME
 * index the VS Code knowledge commands ask — the workspace root's host knowledge index
 * (`knowledge/index/hostKnowledgeIndex.ts`) with the loaded knowledge packs merged in
 * (`withLoadedPacks`) — read through the shared `indexRecallSource`, so the editor, the web chat
 * (`webKnowledgeRecallSource`), the cloud and on-prem runs all fill the run's context pack from one
 * recall contract. Asked once per run (the agent wraps it in `perRunRecall`). A failing index is
 * REPORTED through `report` (`reportingRecall`) and answers no knowledge, never a run failure.
 *
 * No folder open is no workspace index, not no knowledge: the loaded packs still answer.
 * Pure Node (no `vscode` import).
 */

import { indexRecallSource, reportingRecall, type RecallSource } from "@builderforce/agent-run";
import type { RecallingIndex } from "@builderforce/agent-tools/knowledge-index";
import { workspaceKnowledgeIndex } from "../knowledge/index/hostKnowledgeIndex";
import { withLoadedPacks } from "../knowledge/packs/packIndexing";

export interface EditorRecallOptions {
  /** Where a failed recall is reported (the editor binds its output log). */
  report: (error: unknown) => void;
  /** The workspace's own index; default the editor's (`hostKnowledgeIndex.ts`). */
  index?: (root: string) => RecallingIndex;
  /** The loaded-packs merge; default the editor's (`withLoadedPacks`). */
  withPacks?: (primary: RecallingIndex | undefined) => RecallingIndex;
}

/** The editor's recall port over the open workspace root's knowledge index (read when the run asks). */
export function editorRecallSource(workspaceRoot: () => string, opts: EditorRecallOptions): RecallSource {
  const index = opts.index ?? workspaceKnowledgeIndex;
  const merge = opts.withPacks ?? withLoadedPacks;
  return reportingRecall(
    indexRecallSource(async () => {
      const root = workspaceRoot();
      return merge(root ? index(root) : undefined);
    }),
    opts.report,
  );
}
