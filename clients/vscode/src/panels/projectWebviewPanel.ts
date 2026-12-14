import * as vscode from "vscode";
import { getTenantJwt } from "../bfApi";
import { getBaseUrl, SECRET_KEY } from "../gateway/gateway";
import { WebviewPanelBase, type WebviewInbound } from "./webviewShared";

interface ProjectPanelOptions {
  viewType: string;
  title: string;
  htmlTitle: string;
  view: string;
  actionType: string;
  labels(): Record<string, string>;
}

/** Project views share the ready handshake and refresh on focus. Each view owns its actions. */
export abstract class ProjectWebviewPanel<Action> extends WebviewPanelBase<WebviewInbound & { action?: Action }> {
  protected constructor(
    ctx: vscode.ExtensionContext,
    protected readonly projectId: number,
    private readonly projectName: string,
    private readonly options: ProjectPanelOptions,
  ) {
    super(ctx, options);
    this.onDidBecomeVisible(() => this.revalidate());
  }

  protected revalidate(): void {
    this.post({ type: "intent", intent: { kind: "revalidate" } });
  }

  protected async onMessage(msg: WebviewInbound & { action?: Action }): Promise<void> {
    if (msg.type === this.options.actionType && msg.action) this.runAction(msg.action);
    if (msg.type !== "ready") return;
    const signedIn = !!(await this.ctx.secrets.get(SECRET_KEY));
    const token = signedIn ? ((await getTenantJwt(this.ctx.secrets)) ?? null) : null;
    this.post({
      type: "init",
      view: this.options.view,
      baseUrl: getBaseUrl(),
      token,
      signedIn,
      hasWorkspace: !!vscode.workspace.workspaceFolders?.[0],
      project: { id: this.projectId, name: this.projectName },
      tools: [],
      labels: this.options.labels(),
    });
  }

  protected abstract runAction(action: Action): void;
}
