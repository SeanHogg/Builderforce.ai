/**
 * The ONE test for "this shell command still asks a person in Auto" (a destructive command: `git reset --hard`, `git clean -f`).
 * Pure and `vscode`-free, so every surface that gates a command shares it: the Brain run's gate (`nativeRunTool.pausesEvenInAuto`),
 * a local ACP agent's permission request (`agents/localAgentWebviewRun.ts`) and the relay that tells the panel why a card still shows.
 */

import { workspaceCommandNeedsConfirmation } from "@builderforce/agent-tools";

/** A shell command as a string: an agent that reports it as an argv array (`["git", "reset", "--hard"]`) is read as one line. */
function commandText(command: unknown): unknown {
  return Array.isArray(command) && command.every((part) => typeof part === "string") ? command.join(" ") : command;
}

/** The `command` a tool call's argument bag carries (any shape; undefined when it has none). */
export function commandOfArgs(args: unknown): unknown {
  return args && typeof args === "object" && !Array.isArray(args) ? (args as { command?: unknown }).command : undefined;
}

/** Does this command pause for a person even in Auto? */
export function commandPausesEvenInAuto(command: unknown): boolean {
  return workspaceCommandNeedsConfirmation(commandText(command));
}

/** Does a tool call carrying this argument bag run a command that pauses even in Auto? (The tool's NAME is the caller's to judge.) */
export function argsPauseEvenInAuto(args: unknown): boolean {
  return commandPausesEvenInAuto(commandOfArgs(args));
}
