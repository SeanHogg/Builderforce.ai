import * as vscode from "vscode";
import { getBaseUrl, getWebBaseUrl } from "../gateway/gateway";
import { authLabels } from "../auth/authLabels";
import { renderWebviewHtml } from "../panels/webviewShared";
import { handleSharedHostMessage, type WebviewInbound } from "../panels/webviewHostBridge";
import type { SkillsController } from "./skillsController";
import type { SkillsInbound, SkillsOutbound } from "./skillsViewProtocol";

/**
 * The "Skills" sidebar view (Teach once, run, schedule, history). A page of the ONE bundled
 * webview (`webview/src/skills/`), under the shared shell and stylesheet like every other view;
 * its logic is the {@link SkillsController}. This class only owns the webview's lifecycle: it
 * answers the bundle's `ready` with the `init` that selects this screen, hands the controller
 * the page's messages and the page the controller's frames.
 */
export class SkillsViewProvider implements vscode.WebviewViewProvider {
  static readonly viewType = "builderforce.skills";
  private view: vscode.WebviewView | undefined;
  private controller: SkillsController | undefined;

  constructor(private readonly ctx: vscode.ExtensionContext) {}

  /** Late-bound: the controller posts through this provider, so it cannot exist first. */
  attach(controller: SkillsController): void {
    this.controller = controller;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.ctx.extensionUri, "media")],
    };
    // Listener BEFORE html: the bundle posts `ready` at module load.
    view.webview.onDidReceiveMessage((m: unknown) => void this.onMessage(m));
    view.webview.html = renderWebviewHtml(view.webview, this.ctx, { title: vscode.l10n.t("Procedures") });
    view.onDidChangeVisibility(() => {
      if (view.visible) void this.controller?.push();
    });
    view.onDidDispose(() => {
      if (this.view === view) this.view = undefined;
    });
  }

  /** Re-send state (sign-in or a setting changed). No-op while the view is closed. */
  refresh(): void {
    if (this.view) void this.controller?.push();
  }

  /** Deliver one frame to the page; dropped when the view is not open. */
  post(message: SkillsOutbound): void {
    void this.view?.webview.postMessage(message);
  }

  private async onMessage(message: unknown): Promise<void> {
    if (!isInbound(message)) return;
    const view = this.view;
    if (await handleSharedHostMessage(this.ctx, view?.webview, message as WebviewInbound, view)) return;
    // `ready` selects the screen; the state follows only once the screen says it is listening.
    if (message.type === "ready") this.sendInit();
    else if (message.type === "skills.mounted") await this.controller?.handle({ type: "ready" });
    else await this.controller?.handle(message);
  }

  private sendInit(): void {
    const view = this.view;
    if (!view) return;
    void view.webview.postMessage({
      type: "init",
      view: "skills",
      baseUrl: getBaseUrl(),
      token: null,
      // The screen needs no tenant token; the account state it shows rides its own `state` frame.
      signedIn: false,
      hasWorkspace: !!vscode.workspace.workspaceFolders?.[0],
      webOrigin: getWebBaseUrl(),
      extensionVersion: this.ctx.extension.packageJSON.version as string,
      labels: { ...authLabels(), "canvas.locale": vscode.env.language },
    });
  }
}

type PageMessage = SkillsInbound | { type: "skills.mounted" };

function isInbound(m: unknown): m is PageMessage {
  return !!m && typeof m === "object" && typeof (m as { type?: unknown }).type === "string";
}
