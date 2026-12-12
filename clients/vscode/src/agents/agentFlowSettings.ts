/**
 * The person's Agent Flow policy (`builderforce.agentFlow`) — who executes and who reviews. ONE reader and ONE
 * writer for the whole editor: the webview posts `agentFlow.set`, the host writes it here, and the configuration
 * change re-pushes `init` so every open surface shows the same policy.
 *
 * The setting is `"scope": "application"` and is read through `inspect().globalValue`: a `.vscode/settings.json`
 * a cloned repository ships must not choose which agent edits the person's files.
 */
import * as vscode from "vscode";
import { normalizeAgentFlow, type AgentFlowPolicy } from "@seanhogg/builderforce-brain-embedded";

export const AGENT_FLOW_SETTING = "builderforce.agentFlow";

/** The policy in force: the user-scope value, tolerantly parsed; the default (Auto Flow) when none was saved. */
export function readAgentFlow(): AgentFlowPolicy {
  const value = vscode.workspace.getConfiguration("builderforce").inspect?.<unknown>("agentFlow")?.globalValue;
  return normalizeAgentFlow(value);
}

/** Save `policy` (normalized first, so a bad webview message can never persist garbage). Resolves with what was saved. */
export async function writeAgentFlow(policy: unknown): Promise<AgentFlowPolicy> {
  const normalized = normalizeAgentFlow(policy);
  await vscode.workspace.getConfiguration("builderforce").update("agentFlow", normalized, vscode.ConfigurationTarget.Global);
  return normalized;
}
