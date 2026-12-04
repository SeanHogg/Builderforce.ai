import * as vscode from "vscode";

/** The setting that registers or overrides local agents. */
export const AGENTS_SETTING = "builderforce.agents.acp";

/** Open the Settings editor filtered to the local-agents setting (where the person registers an agent). */
export function openAgentSettings(): Thenable<unknown> {
  return vscode.commands.executeCommand("workbench.action.openSettings", AGENTS_SETTING);
}
