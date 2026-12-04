/**
 * Upgrade one scope's `.builderforce/` to the layout the published manifest
 * (`@seanhogg/builderforce-memory/workspace`) describes, through the ONE node adapter.
 *
 * A folder written by a NEWER build is left untouched and logged once per folder per session (it is not an
 * error: the user simply has a newer BuilderForce elsewhere). A failed upgrade rejects, for the caller to report.
 * No `vscode` import.
 */

import * as path from "node:path";
import { nodeBuilderforceFs } from "@builderforce/agent-tools/node-workspace-fs";
import { upgradeWorkspace } from "@seanhogg/builderforce-memory/workspace";
import { KNOWLEDGE_DIRS } from "@builderforce/agent-tools";
import { hostLog } from "../host/hostLog";

const loggedNewer = new Set<string>();

export async function upgradeBuilderforceScope(
  scopeRoot: string,
  log: (line: string) => void = hostLog,
): Promise<void> {
  const result = await upgradeWorkspace(nodeBuilderforceFs(path.join(scopeRoot, KNOWLEDGE_DIRS.root)));
  if (result.newer && !loggedNewer.has(scopeRoot)) {
    loggedNewer.add(scopeRoot);
    log(`${scopeRoot}: .builderforce/ is layout v${result.from}, newer than this BuilderForce understands; left untouched.`);
  }
}

/** Forget which folders were logged — a test. */
export function resetUpgradeScopeLog(): void {
  loggedNewer.clear();
}
