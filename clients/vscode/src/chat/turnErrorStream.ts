/**
 * How a failed BuilderForce turn reads in the native chat (`builderforceTurn.ts`'s `onError`):
 *
 *  - a turn nothing could take for a reason sign-in won't fix (`no_local_model`,
 *    `no_specific_model`) gets its remedies as buttons;
 *  - a missing adapter base / an undownloaded model (`adapter_base_missing`,
 *    `model_not_downloaded`) gets the sentence and, when it names the ref, a "Download {model}"
 *    button (`builderforce.downloadModel`);
 *  - anything else is the error verdict, with an entitlement's fix appended as a link.
 */
import * as vscode from "vscode";
import type { ChatErrorAction } from "@seanhogg/builderforce-brain-embedded/chatError";
import { downloadModelButton, downloadModelMessage } from "../models/downloadModelAction";
import { streamNoLocalModel } from "../models/noLocalModelPrompt";
import { formatChatErrorVerdict } from "../platform/upgradeAction";
import type { TurnSink } from "./turnSink";

export function streamTurnError(stream: Pick<TurnSink, "markdown" | "button">, message: string, action: ChatErrorAction | null | undefined): void {
  if (action?.kind === "no_local_model" || action?.kind === "no_specific_model") {
    stream.markdown("\n\n");
    streamNoLocalModel(stream, action.kind);
    return;
  }
  if (action?.kind === "adapter_base_missing" || action?.kind === "model_not_downloaded") {
    stream.markdown(`\n\n${downloadModelMessage(action)}\n\n`);
    const button = downloadModelButton(action);
    if (button) stream.button(button);
    return;
  }
  stream.markdown(`\n\n**${vscode.l10n.t("Error:")}** ${formatChatErrorVerdict(message, action ?? null)}\n`);
}
