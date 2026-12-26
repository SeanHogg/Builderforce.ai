import * as vscode from "vscode";

export interface SidebarWebviewHooks {
  /** The page. Read only once the message listener is attached. */
  html(): string;
  onMessage(message: unknown): void;
  /** The view was shown again (never called while it is hidden). */
  onVisible(): void;
  onDispose(): void;
}

/**
 * Mounts a page of the bundled webview in a sidebar view: scripts on, resources from the extension's `media` folder only, and
 * the message listener attached BEFORE the html, because the bundle posts `ready` at module load.
 */
export function mountSidebarWebview(view: vscode.WebviewView, ctx: vscode.ExtensionContext, hooks: SidebarWebviewHooks): void {
  view.webview.options = {
    enableScripts: true,
    localResourceRoots: [vscode.Uri.joinPath(ctx.extensionUri, "media")],
  };
  view.webview.onDidReceiveMessage((message: unknown) => hooks.onMessage(message));
  view.webview.html = hooks.html();
  view.onDidChangeVisibility(() => {
    if (view.visible) hooks.onVisible();
  });
  view.onDidDispose(() => hooks.onDispose());
}
