import * as vscode from "vscode";
import { SECRET_KEY } from "../gateway/gateway";
import { enterSession, isFolderDraft, type WorkspaceCanvasSession } from "./workspaceSession";

/**
 * The session a link or a pick opens. Signed out only a draft of this device can be (`onDevice`, as the page that holds them says);
 * for any other the person is asked to sign in, and it opens once they have. Undefined: they did not.
 */
export async function sessionToEnter(ctx: vscode.ExtensionContext, id: string, onDevice = false): Promise<WorkspaceCanvasSession | undefined> {
  const signedIn = async () => !!(await ctx.secrets.get(SECRET_KEY));
  if (await signedIn()) return enterSession(ctx, id, true);
  if (onDevice || isFolderDraft(ctx, id)) return enterSession(ctx, id, false);
  const signIn = vscode.l10n.t("Sign in");
  if (await vscode.window.showInformationMessage(vscode.l10n.t("Sign in to open this session."), signIn) !== signIn) return undefined;
  await vscode.commands.executeCommand("builderforce.signIn");
  return await signedIn() ? enterSession(ctx, id, true) : undefined;
}
