import { givenBoardName } from "@builderforce/creation-canvas-contract";
import * as vscode from "vscode";

/** A session's name as a person reads it: the one somebody gave it, else the default in the editor's language. */
export function sessionName(title: unknown): string {
  return givenBoardName(title) ?? vscode.l10n.t("Untitled Session");
}
