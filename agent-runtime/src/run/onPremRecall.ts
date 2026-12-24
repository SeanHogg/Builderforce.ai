/**
 * onPremRecall — the ON-PREM binding of the run's knowledge recall port (OWN-G010,
 * `@builderforce/agent-run` `RecallSource`, docs/specs/own-model.md §5 "Run context").
 *
 * The workspace's replicated knowledge index (`agents/knowledge/index/onPremKnowledgeIndex.ts`,
 * the agent-tools host index over the folder's local store) — the same index `knowledge.ask`
 * answers from, so the run's recall and the PreFetch answer cannot disagree. Opened lazily, only
 * when the run recalls, and only for a workspace that HAS a knowledge index on disk
 * (`<workspace>/.builderforce/knowledge`): a recall never seeds an index in a folder nobody
 * reviewed. Asked once per run (`perRunRecall`); a failure is LOGGED and answers no knowledge.
 */

import { existsSync } from "node:fs";
import { indexRecallSource, perRunRecall, reportingRecall, type ContextSource, type RecallingKnowledgeIndex, type RecallSource } from "@builderforce/agent-run";
import { knowledgeIndexDir } from "@builderforce/agent-tools/knowledge-index.js";
import { onPremWorkspaceKnowledgeIndex } from "../agents/knowledge/index/onPremKnowledgeIndex.js";
import { logWarn } from "../logger.js";

/** The workspace's knowledge index, or none when the workspace has never been indexed. */
export function existingWorkspaceIndex(workspaceRoot: string): RecallingKnowledgeIndex | undefined {
  return existsSync(knowledgeIndexDir(workspaceRoot)) ? onPremWorkspaceKnowledgeIndex(workspaceRoot) : undefined;
}

/** The workspace's knowledge index as the run's recall port. `indexOf` is injected by tests. */
export function onPremRecallSource(
  workspaceRoot: string,
  indexOf: (root: string) => RecallingKnowledgeIndex | undefined = existingWorkspaceIndex,
): RecallSource {
  return perRunRecall(reportingRecall(indexRecallSource(async () => indexOf(workspaceRoot)), (error) => {
    logWarn(`[on-prem] knowledge recall failed (${workspaceRoot}): ${error instanceof Error ? error.message : String(error)}`);
  }));
}

/** The host's context source with the workspace's knowledge port, unless the host bound its own. */
export function withOnPremRecall(context: ContextSource, workspaceRoot: string, recall: RecallSource = onPremRecallSource(workspaceRoot)): ContextSource {
  return context.recall ? context : { ...context, recall };
}
