import * as vscode from "vscode";
import { getSessionTabMode } from "../gateway/gateway";
import { BuilderForcePanel } from "../panels/builderforcePanel";
import { revealChatView } from "../panels/chatView";
import type { BrainIntent } from "./workspaceSurfaceTypes";
import type { WorkspaceEntrySurface } from "./workspaceInit";
import type { Opening } from "./openedAt";
import type { WorkspaceCanvasSession } from "./workspaceSession";

/**
 * THE way into the workspace — every "open a chat / open a board" entry point calls
 * this, so where a conversation lands is decided once.
 *
 * - A CHAT in the default `reuse` mode goes to the agent chat area (the secondary-
 *   sidebar view, beside Chat / Claude Code / Codex): one chat surface, one place.
 * - A BOARD needs the editor's width, and `perSession` mode asked for one editor tab
 *   per conversation — both go to {@link BuilderForcePanel}.
 */
export async function openWorkspace(
  ctx: vscode.ExtensionContext,
  intent?: BrainIntent,
  opts?: { surface?: WorkspaceEntrySurface; sessionId?: string; session?: WorkspaceCanvasSession } & Opening,
): Promise<void> {
  const surface = opts?.surface ?? "chat";
  if (surface === "chat" && !opts?.sessionId && getSessionTabMode() === "reuse") {
    if (await revealChatView(intent)) return;
  }
  await BuilderForcePanel.open(ctx, intent, opts);
}
