/**
 * The editor's `RUN_COMPOSER_COMMAND` handler (`extension.ts` registers it): validates the command's arguments and runs the
 * line through `runRecordedComposerLine`, with the editor-localised timeout line. Args: `(line, chatId?)` — an agent's tool
 * call passes its run's chat so the line is recorded THERE; a person typing in the palette passes none and gets a new chat.
 */
import * as vscode from "vscode";
import type { ComposerOutcome } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { runRecordedComposerLine, type RecordedLinePorts } from "./recordedLine";

/** A chat id is a positive integer; anything else (an absent or malformed argument) means "no chat given". */
export function chatIdArg(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

export function runRecordedComposerCommand(line: unknown, chatId: unknown, ports: Omit<RecordedLinePorts, "timeoutLine">): Promise<ComposerOutcome> {
  if (typeof line !== "string") throw new TypeError("A composer command line is required.");
  return runRecordedComposerLine(
    line,
    { ...ports, timeoutLine: (seconds) => vscode.l10n.t("The command did not finish within {0} seconds.", seconds) },
    chatIdArg(chatId),
  );
}
