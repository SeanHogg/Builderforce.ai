import * as vscode from "vscode";
import { isSubscriptionSignInUrl } from "@builderforce/model-catalog";
import { artifactRoutePath } from "@seanhogg/builderforce-brain-embedded";
import { surfaceError } from "../diagnostics/errorReporter";
import { getWebBaseUrl } from "../gateway/gateway";
import { navigateFromCanvas, openCapturedFile } from "../panels/canvasHostActions";
import { isAllSessions, queryOfPath } from "../panels/canvasPath";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

/** An address followed from the canvas: all the sessions are in the World, one session is opened as its address asks, and any other is the web's. */
function followAddress({ path, chat, onDevice }: BrainInbound, hooks: SurfaceHandlerEnv["hooks"]): void {
  if (!path) return;
  if (hooks.openSessions && isAllSessions(path)) {
    hooks.openSessions().catch((error: unknown) => surfaceError(error, "workspace:openSessions", vscode.l10n.t("The Agent World could not complete that action.")));
    return;
  }
  navigateFromCanvas(path, (sessionId) => {
    const opening = { query: queryOfPath(path), ...(chat === true && { chat: true }) };
    hooks.openBoard?.(sessionId, onDevice === true, opening).catch((error: unknown) => surfaceError(error, "workspace:openBoard", vscode.l10n.t("This session could not be opened.")));
  });
}

/**
 * The fire-and-forget "open something / run a command" messages of the workspace surface: they answer
 * nothing, so they need only the hooks. Returns whether `msg` was one of them.
 */
export async function handleOpenMessage(msg: BrainInbound, env: SurfaceHandlerEnv): Promise<boolean> {
  switch (msg.type) {
    case "canvas.openFile":
      if (msg.path) await openCapturedFile(msg.path, msg.range);
      return true;
    case "canvas.navigate":
      followAddress(msg, env.hooks);
      return true;
    // The board could not be drawn. It is reported HERE because a webview's console
    // is not somewhere anyone looks, and "the canvas doesn't load" is otherwise a
    // report with nothing attached to it.
    case "canvas.error":
      console.error(`[builderforce] canvas failed to render: ${typeof msg.message === "string" ? msg.message : ""}`, msg.stack, msg.componentStack);
      void vscode.window.showWarningMessage(
        vscode.l10n.t("BuilderForce: the session could not be drawn ({0}). The conversation is still available.", typeof msg.message === "string" ? msg.message : "unknown error"),
      );
      return true;
    case "canvas.i18nError":
      // A missing key renders as the key rather than blanking the board; log it so
      // the gap is visible instead of silently shipping raw identifiers.
      console.warn(`[builderforce] canvas i18n: ${typeof msg.message === "string" ? msg.message : ""}`);
      return true;
    // Triage: the webview built a full transcript (turns + tool I/O + errors);
    // the privileged host writes it to the clipboard reliably (a sandboxed
    // webview can't), so a "No response" turn can be pasted out to debug.
    case "copy":
      await vscode.env.clipboard.writeText(typeof msg.text === "string" ? msg.text : "");
      void vscode.window.showInformationMessage(vscode.l10n.t("Chat diagnostics copied to clipboard."));
      return true;
    // Open a linked work item (clicked in the ChatTicketsPanel) in its web view. The
    // routing TABLE is shared (`artifactRoutePath`, brain-embedded); the host only
    // decides which deployment it is opened against.
    case "open.artifact": {
      const path = artifactRoutePath(
        typeof msg.kind === "string" ? msg.kind : "",
        typeof msg.ref === "string" ? msg.ref : null,
        typeof msg.projectId === "number" ? msg.projectId : null,
      );
      void vscode.env.openExternal(vscode.Uri.parse(`${getWebBaseUrl()}${path}`));
      return true;
    }
    // Open a web-app page in the browser — the account chip and the error
    // banner's Upgrade / Add-a-card buttons. The webview supplies only the PATH;
    // the host owns the base URL (setting-driven, `getWebBaseUrl`), and the path
    // is constrained to a same-origin absolute path so a compromised webview
    // can't turn this into an open redirect.
    case "open.web": {
      const path = typeof msg.path === "string" ? msg.path : "";
      if (/^\/[^/\\]/.test(path)) {
        void vscode.env.openExternal(vscode.Uri.parse(`${getWebBaseUrl()}${path}`));
      }
      return true;
    }
    // Connected accounts → Reconnect: the provider's sign-in page, whose URL the
    // gateway minted (it carries the PKCE challenge, so the host cannot build it).
    // Opened only on a provider's own sign-in domains (the shared provider table),
    // so a compromised webview cannot turn this into an open redirect.
    case "open.external": {
      const url = typeof msg.url === "string" ? msg.url : "";
      if (isSubscriptionSignInUrl(url)) void vscode.env.openExternal(vscode.Uri.parse(url));
      return true;
    }
    // The chat's pending-changes bar: open ONE changed file's diff, or take the
    // user to the full Changes list. Both go through the same commands the sidebar
    // uses, so "open" and "review" mean exactly one thing across the extension.
    case "changes.openDiff": {
      const { detectPendingChanges } = await import("../git/gitChanges");
      const { openPendingChange } = await import("../git/pendingChangesController");
      const set = await detectPendingChanges();
      const file = set.repos.flatMap(repo => repo.changes).find(change => change.path === msg.changePath);
      if (file) await openPendingChange(file);
      return true;
    }
    case "changes.open":
      if (typeof msg.changePath === "string" && msg.changePath) {
        void vscode.commands.executeCommand("builderforce.openChange", {
          path: msg.changePath,
          status: typeof msg.changeStatus === "string" ? msg.changeStatus : "modified",
        });
      }
      return true;
    case "changes.review":
      void vscode.commands.executeCommand("builderforce.reviewChanges");
      return true;
    // Run the existing connection-diagnostics command (opens the output channel).
    case "diagnose":
      void vscode.commands.executeCommand("builderforce.diagnose");
      return true;
    // The chat header's Visualize lever: the board lives in its own editor panel.
    case "visualization.open":
      void vscode.commands.executeCommand("builderforce.openVisualization", ...(msg.kind === "agents" ? [{ kind: "agents" }] : []));
      return true;
    // Composer `/` menu → account settings.
    case "settings":
      void vscode.commands.executeCommand("builderforce.openSettings");
      return true;
    default:
      return false;
  }
}
