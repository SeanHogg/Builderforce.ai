import * as vscode from "vscode";

/**
 * WHERE the chat-session turn runs - read once, here. `inProcess` (the default) drives the
 * turn through the extension's own run host; `acp` hands it to a BuilderForce agent runtime
 * spawned as a child process and spoken to over the Agent Client Protocol.
 */
export type AgentRuntimeTransport = "inProcess" | "acp";

const SECTION = "builderforce";
const TRANSPORT_KEY = "agentRuntime.transport";
const ACP_COMMAND_KEY = "agentRuntime.acpCommand";
const DEFAULT_TRANSPORT: AgentRuntimeTransport = "inProcess";
/** The CLI the `acp` transport spawns when the (machine-scoped) setting names none. */
const DEFAULT_ACP_COMMAND = "builderforce";

/** The configured transport; anything unrecognised reads as the default. */
export function agentRuntimeTransport(): AgentRuntimeTransport {
  const value = vscode.workspace.getConfiguration(SECTION).get<string>(TRANSPORT_KEY);
  return value === "acp" ? "acp" : DEFAULT_TRANSPORT;
}

/**
 * The executable the `acp` transport spawns. Machine-scoped in `package.json`, so a cloned
 * repository's `.vscode/settings.json` can never choose it.
 */
export function acpCommand(): string {
  return vscode.workspace.getConfiguration(SECTION).get<string>(ACP_COMMAND_KEY)?.trim() || DEFAULT_ACP_COMMAND;
}

/** Switch this user back to the in-process runtime (the remedy offered when the ACP runtime cannot start). */
export async function useInProcessTransport(): Promise<void> {
  await vscode.workspace.getConfiguration(SECTION).update(TRANSPORT_KEY, DEFAULT_TRANSPORT, vscode.ConfigurationTarget.Global);
}
