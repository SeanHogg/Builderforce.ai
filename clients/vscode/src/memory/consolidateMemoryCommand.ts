/**
 * `builderforce.consolidateMemory` ("BuilderForce: Consolidate Memory"): promote the session stash to the
 * committed long-term memory now (the same `promoteSessionToLongTerm` a consolidation marker triggers).
 */

import * as vscode from "vscode";
import { promoteSessionToLongTerm, type PromotionResult } from "./longTermPromotion";

export const CONSOLIDATE_MEMORY_COMMAND = "builderforce.consolidateMemory";

/** The message a finished promotion tells the user. */
export function consolidateMessage(result: PromotionResult): { level: "info" | "warn"; text: string } {
  if (result.failed > 0) {
    return { level: "warn", text: vscode.l10n.t("BuilderForce: some long-term memory could not be written. See the BuilderForce output for details; nothing was lost, so try again.") };
  }
  if (result.maps === 0 && result.facts === 0) {
    return { level: "info", text: vscode.l10n.t("BuilderForce: nothing to consolidate yet. Runs stash what they learn; try again after a run.") };
  }
  return {
    level: "info",
    text: vscode.l10n.t("BuilderForce: consolidated {0} area(s) and {1} fact(s) into long-term memory (.builderforce/memory/long-term).", result.areas, result.facts),
  };
}

export function registerConsolidateMemoryCommand(): vscode.Disposable {
  return vscode.commands.registerCommand(CONSOLIDATE_MEMORY_COMMAND, async () => {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!root) {
      void vscode.window.showWarningMessage(vscode.l10n.t("BuilderForce: open a folder to consolidate its memory."));
      return;
    }
    const { level, text } = consolidateMessage(await promoteSessionToLongTerm(root));
    void (level === "warn" ? vscode.window.showWarningMessage(text) : vscode.window.showInformationMessage(text));
  });
}
