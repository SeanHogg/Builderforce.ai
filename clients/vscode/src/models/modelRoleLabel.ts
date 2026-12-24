/**
 * A model role (`ModelRole`, `@builderforce/agent-tools`: plan, code, review, …) as the person
 * reads it inside a sentence ("Download {model} to use it for {role}?"), in the editor's language.
 * A role this table does not know reads as its id, so a new role is never dropped from a prompt.
 */
import * as vscode from "vscode";

export function modelRoleLabel(role: string): string {
  switch (role) {
    case "plan":
      return vscode.l10n.t("planning");
    case "code":
      return vscode.l10n.t("coding");
    case "review":
      return vscode.l10n.t("code review");
    case "verify":
      return vscode.l10n.t("verification");
    case "explore":
      return vscode.l10n.t("exploring the code");
    case "chat":
      return vscode.l10n.t("chat");
    case "utility":
      return vscode.l10n.t("quick utility tasks");
    default:
      return role;
  }
}
