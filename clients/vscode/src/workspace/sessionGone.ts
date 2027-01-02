import type * as vscode from "vscode";
import { forgetOpenSession } from "./openSession";
import { forgetBoundDraft, giveUpDraft } from "./workspaceSession";

/**
 * A session was deleted or archived: nothing in this window goes back to it. A saved one that is gone is not remembered either
 * (`lastSavedSession`). The panels that are in it leave it by `leaveSessionEverywhere`, which calls this.
 */
export async function sessionGone(ctx: vscode.ExtensionContext, sessionId: string): Promise<void> {
  forgetOpenSession(sessionId);
  await giveUpDraft(ctx, sessionId);
  await forgetBoundDraft(ctx, sessionId);
}
