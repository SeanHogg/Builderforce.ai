/**
 * Upgrade a workspace's `.builderforce/` folder to the layout the published manifest
 * (`@seanhogg/builderforce-memory/workspace`) describes, through the ONE node adapter. Run once at the
 * knowledge loop's start, before any note is written.
 *
 * Never throws: a failed upgrade is logged and the loop carries on (its notes still land, under the
 * new layout, in a folder the next start will migrate). A newer folder than this build knows is left untouched.
 */

import path from "node:path";
import { nodeBuilderforceFs } from "@builderforce/agent-tools/node-workspace-fs";
import { upgradeWorkspace } from "@seanhogg/builderforce-memory/workspace";
import { KNOWLEDGE_DIRS } from "@builderforce/agent-tools";
import { logDebug, logWarn } from "../logger.js";

export async function upgradeKnowledgeWorkspace(workspaceDir: string): Promise<void> {
  try {
    const result = await upgradeWorkspace(nodeBuilderforceFs(path.join(workspaceDir, KNOWLEDGE_DIRS.root)));
    if (result.newer) {
      logDebug(`[knowledge-loop] ${workspaceDir}: .builderforce/ is newer than this build (v${result.from}); left untouched`);
    } else if (result.applied.length > 0) {
      logDebug(`[knowledge-loop] ${workspaceDir}: .builderforce/ upgraded v${result.from} -> v${result.to}`);
    }
  } catch (err) {
    logWarn(`[knowledge-loop] ${workspaceDir}: .builderforce/ upgrade failed: ${String(err)}`);
  }
}
