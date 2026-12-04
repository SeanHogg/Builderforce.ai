import * as vscode from "vscode";
import { AcpAuthRequiredError } from "../acp/acpErrors";
import { messageOf } from "../shared/messageOf";
import type { LocalAgentDefinition } from "./localAgentTypes";

/**
 * What a failed local-agent turn tells the person, naming the agent and the fix. An agent that needs a sign-in says to run its own CLI
 * once in a terminal (the CLI owns the login); a runtime-end reason already names the agent and is shown as it is.
 */
export function localAgentFailureMessage(error: unknown, agent: Pick<LocalAgentDefinition, "label" | "detectBin">): string {
  if (error instanceof AcpAuthRequiredError) {
    return vscode.l10n.t("{0} needs you to sign in. Run `{1}` in a terminal to sign in, then send your message again.", agent.label, agent.detectBin);
  }
  const message = messageOf(error);
  return message.includes(agent.label) ? message : vscode.l10n.t("The {0} agent failed: {1}", agent.label, message);
}
