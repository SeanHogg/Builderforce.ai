/**
 * The on-device steps of a project type's first run (`firstRunSteps` in the registry):
 *
 *  - "Get this machine ready" — the SAME provisioning a local-first turn starts
 *    (`hostBfi/provision.ts`: the same fit rule, download and progress notification),
 *    asked for here and awaited, so the model is on this machine before the next step;
 *  - "Try it on this machine" — the picked model in the chat, with turns kept on this
 *    machine (Local only), offered beside the rest of the first run.
 *
 * Neither ever stops the project being set up: a machine that cannot run a model locally
 * is told so and goes on with cloud models.
 */
import * as vscode from "vscode";
import { hostModelProvisioner, type ProvisionOutcome } from "../hostBfi/provision";
import { inferenceModeState, setSessionInferenceMode } from "../models/inferenceModeSetting";

/** The chat (`extension.ts` registers it). */
export const OPEN_CHAT_COMMAND = "builderforce.openBrain";

/** What the person reads after an outcome the progress notification does not already cover. */
export function prepareOutcomeMessage(outcome: ProvisionOutcome): string | undefined {
  switch (outcome) {
    case "cached":
      return vscode.l10n.t("This machine is ready: a local model is already downloaded.");
    case "unavailable":
      return vscode.l10n.t("The local engine is not available in this window, so this project uses cloud models for now.");
    case "no-fit":
      return vscode.l10n.t("No local model fits this machine, so this project uses cloud models. The model picker shows what each local model needs.");
    // downloaded / failed / cancelled: the provisioning notification already said so.
    default:
      return undefined;
  }
}

/** "Get this machine ready". */
export async function prepareThisMachine(): Promise<void> {
  // The status bar says what is happening while the fit is checked; a download, when one
  // starts, gets the provisioning notification with its progress and Cancel.
  const outcome = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Window, title: vscode.l10n.t("Getting this machine ready…") },
    () => hostModelProvisioner.prepare(),
  );
  const message = prepareOutcomeMessage(outcome);
  if (message) void vscode.window.showInformationMessage(message);
}

/**
 * Run the picked model in the chat with turns kept on this machine — for THIS session
 * only: the saved inference mode is never written, and "Switch back" ends the session
 * mode, which restores exactly what was in force before.
 */
export async function tryOnThisMachine(): Promise<void> {
  const wasLocalOnly = inferenceModeState().mode === "local-only";
  if (!wasLocalOnly) setSessionInferenceMode("local-only");
  await vscode.commands.executeCommand(OPEN_CHAT_COMMAND);
  if (wasLocalOnly) return;
  const switchBack = vscode.l10n.t("Switch back");
  // Not awaited: the notification can sit in the notification centre for a long time.
  void Promise.resolve(
    vscode.window.showInformationMessage(
      vscode.l10n.t("Switched to Local only for now: turns run on this machine until you close this window or switch back."),
      switchBack,
    ),
  ).then((picked) => {
    if (picked === switchBack) setSessionInferenceMode(undefined);
  });
}

/**
 * Offer "Try it on this machine" before the rest of the first run (labelled
 * `continueLabel`). "stop" when the person tried it or dismissed the offer.
 */
export async function offerTryOnThisMachine(continueLabel: string): Promise<"stop" | undefined> {
  const tryItem = { label: vscode.l10n.t("Try it on this machine"), detail: vscode.l10n.t("Chat with the model you picked, running on this machine.") };
  const continueItem = { label: continueLabel };
  const picked = await vscode.window.showQuickPick([tryItem, continueItem], {
    placeHolder: vscode.l10n.t("What do you want to do with the model?"),
    ignoreFocusOut: true,
  });
  if (picked === continueItem) return undefined;
  if (picked === tryItem) await tryOnThisMachine();
  return "stop";
}
