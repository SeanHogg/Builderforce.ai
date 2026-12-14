import { buildProject360Labels } from "./project360Labels";
import * as vscode from "vscode";
import { getTenantJwt } from "../bfApi";
import { openWorkspace } from "../workspace/openWorkspace";
import { getBaseUrl, SECRET_KEY } from "../gateway/gateway";
import { authLabels } from "../auth/authLabels";
import { WebviewPanelBase, type WebviewInbound } from "./webviewShared";

/** Inbound messages unique to the Project 360 panel (shared cases live in the base). */
interface Project360Inbound extends WebviewInbound {
  action?: Project360ActionMsg;
}

/**
 * Project 360 — the whole-picture project management view, rendered as a bundled
 * React webview (the SAME model the chat uses: the shared <Project360View> from
 * `@seanhogg/builderforce-brain-ui`, hosted in the same webview bundle). We do NOT
 * iframe the web page (that path is unreliable inside a VS Code webview); instead
 * the React screen fetches `GET /api/projects/:id/360` directly over HTTPS with the
 * host-minted tenant token, exactly as the Brain fetches `/api/brain`.
 *
 * The host owns only two privileged things over the typed postMessage bridge:
 *   - minting/refreshing the tenant token
 *   - executing the improve/workforce actions the view raises, by delegating to the
 *     commands it already has (Open Board, Human Requests, run/open a task, Brain seed)
 */
export class Project360Panel extends WebviewPanelBase<Project360Inbound> {
  private static readonly panels = new Map<number, Project360Panel>();

  static open(ctx: vscode.ExtensionContext, projectId: number, projectName: string): void {
    const existing = Project360Panel.panels.get(projectId);
    if (existing) {
      existing.panel.reveal();
      existing.revalidate();
      return;
    }
    Project360Panel.panels.set(projectId, new Project360Panel(ctx, projectId, projectName));
  }

  private constructor(
    ctx: vscode.ExtensionContext,
    private readonly projectId: number,
    private readonly projectName: string,
  ) {
    super(ctx, {
      viewType: "builderforce.project360",
      title: `Project 360 — ${projectName}`,
      htmlTitle: "Project 360",
    });
    // When the panel regains focus, nudge the screen to re-pull — a run may have
    // started or work moved, so "who's working" and the counts stay live.
    this.onDidBecomeVisible(() => this.revalidate());
  }

  private revalidate(): void {
    this.post({ type: "intent", intent: { kind: "revalidate" } });
  }

  protected async onMessage(msg: Project360Inbound): Promise<void> {
    switch (msg.type) {
      case "ready":
        await this.sendInit();
        break;
      case "p360.action":
        if (msg.action) this.runAction(msg.action);
        break;
    }
  }

  /** Delegate a view action to the command the host already owns (DRY — no duplicated
   *  dispatch/approval/plan-limit handling; the panel is a thin trigger surface). */
  private runAction(action: Project360ActionMsg): void {
    switch (action.kind) {
      case "board":
        void vscode.commands.executeCommand("builderforce.openBoard");
        break;
      case "approvals":
        void vscode.commands.executeCommand("builderforce.humanRequests");
        break;
      case "brain":
        openWorkspace(this.ctx, { kind: "seed", text: action.text ?? "" });
        break;
      case "run-task":
        if (action.task) void vscode.commands.executeCommand("builderforce.runTask", { kind: "task", task: action.task });
        break;
      case "open-task":
        if (action.task) void vscode.commands.executeCommand("builderforce.startTaskSession", { kind: "task", task: action.task });
        break;
    }
  }

  private async sendInit(): Promise<void> {
    const signedIn = !!(await this.ctx.secrets.get(SECRET_KEY));
    const token = signedIn ? ((await getTenantJwt(this.ctx.secrets)) ?? null) : null;
    this.post({
      type: "init",
      view: "project360",
      baseUrl: getBaseUrl(),
      token,
      signedIn,
      hasWorkspace: !!vscode.workspace.workspaceFolders?.[0],
      project: { id: this.projectId, name: this.projectName },
      tools: [],
      labels: { ...authLabels(), ...buildProject360Labels() },
    });
  }

  protected onDispose(): void {
    Project360Panel.panels.delete(this.projectId);
  }
}

interface Project360ActionMsg {
  kind: "board" | "approvals" | "brain" | "run-task" | "open-task";
  label?: string;
  text?: string;
  task?: { id: number; key?: string; title: string; taskType?: "task" | "epic" | "gap" };
}
