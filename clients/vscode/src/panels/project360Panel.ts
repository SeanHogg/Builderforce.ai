import { buildProject360Labels } from "./project360Labels";
import { authLabels } from "../auth/authLabels";
import * as vscode from "vscode";
import { openWorkspace } from "../workspace/openWorkspace";
import { ProjectWebviewPanel } from "./projectWebviewPanel";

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
export class Project360Panel extends ProjectWebviewPanel<Project360ActionMsg> {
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
    projectId: number,
    projectName: string,
  ) {
    super(ctx, projectId, projectName, {
      viewType: "builderforce.project360",
      title: `Project 360 — ${projectName}`,
      htmlTitle: "Project 360",
      view: "project360",
      actionType: "p360.action",
      labels: () => ({ ...authLabels(), ...buildProject360Labels() }),
    });
  }

  /** Delegate a view action to the command the host already owns (DRY — no duplicated
   *  dispatch/approval/plan-limit handling; the panel is a thin trigger surface). */
  protected runAction(action: Project360ActionMsg): void {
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
