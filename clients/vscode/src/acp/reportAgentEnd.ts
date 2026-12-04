import * as vscode from "vscode";
import { openAgentSettings } from "../agents/openAgentSettings";
import { BUILDERFORCE_AGENT_ID } from "../agents/localAgentTypes";
import { useInProcessTransport } from "./agentRuntimeSettings";

/** The agent whose command does not exist, when that is why it ended. */
export interface MissingAgent {
  agentId: string;
  label: string;
  command: string;
}

/**
 * Surface an agent's end. A command that does not exist gets the remedy: install it or register its command in the settings and,
 * for the BuilderForce runtime only, switch back to the in-process runtime (one click).
 */
export async function reportAgentEnd(reason: string, missing: MissingAgent | undefined): Promise<void> {
  if (missing === undefined) {
    await vscode.window.showErrorMessage(reason);
    return;
  }
  const openSettings = vscode.l10n.t("Open agent settings");
  const useInProcess = vscode.l10n.t("Use the in-process runtime");
  const isBuilderForce = missing.agentId === BUILDERFORCE_AGENT_ID;
  const message = isBuilderForce
    ? vscode.l10n.t(
        'BuilderForce could not find the ACP runtime command "{0}". Install the BuilderForce CLI, set "builderforce.agentRuntime.acpCommand" to its full path, or switch the agent runtime back to in-process.',
        missing.command,
      )
    : vscode.l10n.t('The {0} agent could not be started: "{1}" was not found. Install it, or register its command in "builderforce.agents.acp".', missing.label, missing.command);
  const pick = await vscode.window.showErrorMessage(message, openSettings, ...(isBuilderForce ? [useInProcess] : []));
  if (pick === openSettings) await openAgentSettings();
  else if (pick === useInProcess) await useInProcessTransport();
}
