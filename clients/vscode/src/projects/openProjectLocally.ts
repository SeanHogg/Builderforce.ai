import * as vscode from "vscode";
import { createLocalProjectInteractive } from "./createProjectInteractive";

/**
 * "Open a project" with no account: a folder or a project on this computer, which need none, and the sign-in for
 * the projects of a BuilderForce workspace.
 */
export async function openProjectLocally(context: vscode.ExtensionContext): Promise<void> {
  const choices = [
    { label: vscode.l10n.t("$(folder-opened) Open a folder"), description: vscode.l10n.t("Work on files on this computer"), run: () => vscode.commands.executeCommand("vscode.openFolder") },
    { label: vscode.l10n.t("$(add) Create a local project"), description: vscode.l10n.t("Plan work on this computer, without an account"), run: () => createLocalProjectInteractive(context) },
    { label: vscode.l10n.t("$(account) Sign in"), description: vscode.l10n.t("Open the projects of your BuilderForce workspace"), run: () => vscode.commands.executeCommand("builderforce.signIn") },
  ];
  const picked = await vscode.window.showQuickPick(choices, { title: vscode.l10n.t("Open a project") });
  await picked?.run();
}
