import { buildProjectPageLabels } from "./projectPageLabels";
import * as vscode from "vscode";
import { getTenantJwt } from "../bfApi";
import { openWorkspace } from "../workspace/openWorkspace";
import { getBaseUrl, SECRET_KEY } from "../gateway/gateway";
import { authLabels } from "../auth/authLabels";
import { WebviewPanelBase, type WebviewInbound } from "./webviewShared";

/** Inbound messages unique to a project-page panel (shared cases live in the base). */
interface ProjectPageInbound extends WebviewInbound {
  action?: ProjectPageActionMsg;
}

/** The list-shaped project pages rendered natively (bundled-React webview, NO iframe —
 *  the same reliable hosting model as the Brain chat + Project 360). Add a view here +
 *  a mapper in the webview's ProjectPageScreen + a menu entry; nothing else. */
export type ProjectPageView = "backlog" | "prd" | "roadmap" | "retros" | "poker";

/** Human labels for the "Open Page…" picker, localized via vscode.l10n. */
export function projectPageChoices(): { view: ProjectPageView; label: string }[] {
  const t = vscode.l10n.t;
  return [
    { view: "backlog", label: t("Backlog") },
    { view: "prd", label: t("PRDs & Specs") },
    { view: "roadmap", label: t("Roadmap") },
    { view: "retros", label: t("Retrospectives") },
    { view: "poker", label: t("Planning Poker") },
  ];
}

/**
 * Project 360's sibling for the LIST-shaped project pages (Backlog, PRDs, …). One
 * bundled-React webview per (view, project); the React <ProjectPageScreen> fetches
 * the view's REST endpoint directly over HTTPS with the host-minted tenant token
 * (exactly as the Brain fetches `/api/brain` and Project 360 fetches `/…/360`), then
 * renders the shared <ProjectListView>. Row actions (open a task, ask the Brain) are
 * forwarded to the commands the host already owns — the panel is a thin trigger.
 */
export class ProjectPagePanel extends WebviewPanelBase<ProjectPageInbound> {
  private static readonly panels = new Map<string, ProjectPagePanel>();

  static open(ctx: vscode.ExtensionContext, view: ProjectPageView, projectId: number, projectName: string): void {
    const keyId = `${view}:${projectId}`;
    const existing = ProjectPagePanel.panels.get(keyId);
    if (existing) {
      existing.panel.reveal();
      existing.revalidate();
      return;
    }
    ProjectPagePanel.panels.set(keyId, new ProjectPagePanel(ctx, view, projectId, projectName, keyId));
  }

  private constructor(
    ctx: vscode.ExtensionContext,
    private readonly view: ProjectPageView,
    private readonly projectId: number,
    private readonly projectName: string,
    private readonly keyId: string,
  ) {
    super(ctx, {
      viewType: "builderforce.projectPage",
      title: `${titleForView(view)} — ${projectName}`,
      htmlTitle: titleForView(view),
    });
    // Re-pull when the panel regains focus — a task may have moved / a spec changed.
    this.onDidBecomeVisible(() => this.revalidate());
  }

  private revalidate(): void {
    this.post({ type: "intent", intent: { kind: "revalidate" } });
  }

  protected async onMessage(msg: ProjectPageInbound): Promise<void> {
    switch (msg.type) {
      case "ready":
        await this.sendInit();
        break;
      case "page.action":
        if (msg.action) this.runAction(msg.action);
        break;
    }
  }

  /** Delegate a row action to the command the host already owns (DRY — no duplicated
   *  session/seed handling; the panel is a thin trigger surface). */
  private runAction(action: ProjectPageActionMsg): void {
    switch (action.kind) {
      case "open-task":
        if (action.task) void vscode.commands.executeCommand("builderforce.startTaskSession", { kind: "task", task: action.task });
        break;
      case "brain":
        // Seed a chat with the row's prompt, and (for a roadmap/spec/etc. row) auto-link
        // the item so the conversation is tied to it — the same way a task session links.
        openWorkspace(this.ctx, {
          kind: "seed",
          text: action.text ?? "",
          ticket: action.ticket
            ? { ...action.ticket, projectId: action.ticket.projectId ?? this.projectId }
            : undefined,
        });
        break;
      case "open-360":
        void vscode.commands.executeCommand("builderforce.openProject360");
        break;
    }
  }

  private async sendInit(): Promise<void> {
    const signedIn = !!(await this.ctx.secrets.get(SECRET_KEY));
    const token = signedIn ? ((await getTenantJwt(this.ctx.secrets)) ?? null) : null;
    this.post({
      type: "init",
      view: this.view,
      baseUrl: getBaseUrl(),
      token,
      signedIn,
      hasWorkspace: !!vscode.workspace.workspaceFolders?.[0],
      project: { id: this.projectId, name: this.projectName },
      tools: [],
      labels: { ...authLabels(), ...buildProjectPageLabels() },
    });
  }

  protected onDispose(): void {
    ProjectPagePanel.panels.delete(this.keyId);
  }
}

interface ProjectPageActionMsg {
  kind: "open-task" | "brain" | "open-360";
  text?: string;
  task?: { id: number; key?: string; title: string; taskType?: "task" | "epic" | "gap" };
  /** For a `brain` row (roadmap/spec/…): the work item to auto-link to the chat. */
  ticket?: { kind: string; ref: string; title?: string; projectId?: number };
}

function titleForView(view: ProjectPageView): string {
  return projectPageChoices().find((c) => c.view === view)?.label ?? "BuilderForce";
}
