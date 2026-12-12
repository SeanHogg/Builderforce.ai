/**
 * The Agent Flow policy lives in `builderforce.agentFlow`; an already-open panel carries it in `init`, so a change of the setting
 * (from the composer's Agents menu or settings.json) must re-push `init`. The wiring is here so `extension.ts` only calls it.
 */
import * as vscode from "vscode";
import { AGENT_FLOW_SETTING } from "./agentFlowSettings";

/** Calls `onChange` whenever the Agent Flow setting changes; the returned disposable stops it. */
export function watchAgentFlowSetting(onChange: () => void): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(AGENT_FLOW_SETTING)) onChange();
  });
}
