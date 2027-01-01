import * as vscode from "vscode";
import { listHumanRequests, type BfApproval } from "../bfApi";
import { SECRET_KEY } from "../gateway/gateway";
import { getSelectedProject, onProjectChange } from "../project/projectState";
import { getProjectNames, projectLabel } from "../project/projectNames";
import { recentRead } from "../shared/recentRead";

/**
 * The lists of the World's Needs you tab — the proactive "what needs
 * you" surface that keeps the team's work in the editor instead of a dashboard.
 * `InboxTreeProvider` is its "Needs you" group: pending human-in-the-loop approvals
 * (live, server-side). `InboxQuickActionsProvider` is its "Quick actions" group: the
 * entry points that hand the unified Brain a job with its shared platform + git tools
 * (review pull requests + CI, fix production errors, open a pull request). The
 * approvals are the only items NOT already shown elsewhere (the Tasks list
 * covers tasks), so this never duplicates another list.
 *
 * Like the Sessions list, the approvals key off the active project: with a project
 * selected only that project's approvals show; with none selected every approval shows,
 * each labelled with the project it belongs to (or "No project").
 */

type InboxNode =
  | { kind: "approval"; approval: BfApproval }
  | { kind: "empty"; label: string };

interface QuickAction { label: string; tooltip: string; icon: string; command: string }

/** The always-present Brain entry points, in priority order. Static: no fetch. */
export class InboxQuickActionsProvider implements vscode.TreeDataProvider<QuickAction> {
  getTreeItem(node: QuickAction): vscode.TreeItem {
    const item = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.None);
    item.iconPath = new vscode.ThemeIcon(node.icon);
    item.tooltip = node.tooltip;
    item.command = { command: node.command, title: node.label };
    item.contextValue = "builderforceInboxAction";
    return item;
  }

  getChildren(element?: QuickAction): QuickAction[] {
    if (element) return [];
    return [
      { label: vscode.l10n.t("Review pull requests"), tooltip: vscode.l10n.t("List your open PRs and their CI status, and triage them"), icon: "git-pull-request", command: "builderforce.reviewPullRequests" },
      { label: vscode.l10n.t("Fix production errors"), tooltip: vscode.l10n.t("See your unresolved runtime errors and fix the top one"), icon: "bug", command: "builderforce.fixErrors" },
      { label: vscode.l10n.t("Open a pull request"), tooltip: vscode.l10n.t("Review your changes, commit on a branch, and open a PR"), icon: "git-commit", command: "builderforce.openPullRequest" },
    ];
  }
}

export class InboxTreeProvider implements vscode.TreeDataProvider<InboxNode> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private static readonly TTL = 5_000;
  private readonly pending = recentRead(() => listHumanRequests(this.secrets, { status: "pending" }), InboxTreeProvider.TTL);

  // Set during getChildren so getTreeItem knows whether to label each approval with its
  // project: unfiltered lists show the project; a project-scoped list implies it.
  private filtered = false;
  private projectNameById = new Map<number, string>();
  private _pendingCount = 0;

  /** Requests waiting on you in the current scope, as of the last load. */
  get pendingCount(): number {
    return this._pendingCount;
  }

  constructor(private readonly secrets: vscode.SecretStorage) {
    // The active project scopes this list — repaint when it changes.
    onProjectChange(() => this.refresh());
  }

  /** Drop the cache and repaint (after sign-in / resolving an approval). */
  refresh(): void {
    this.pending.drop();
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(node: InboxNode): vscode.TreeItem {
    if (node.kind === "empty") {
      const item = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.None);
      item.iconPath = new vscode.ThemeIcon("check");
      return item;
    }
    const a = node.approval;
    const label = a.description?.trim() || a.actionType || vscode.l10n.t("Approval request");
    const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
    item.id = `approval:${a.id}`;
    const kind = a.kind === "question" ? vscode.l10n.t("question") : a.kind === "feedback" ? vscode.l10n.t("feedback") : vscode.l10n.t("approval");
    // Unfiltered (all projects): prefix the project so a mixed queue stays legible.
    const project = this.filtered ? undefined : projectLabel(this.projectNameById, a.projectId);
    item.description = project ? `${project} · ${kind}` : kind;
    item.iconPath = new vscode.ThemeIcon(a.kind === "approval" ? "shield" : "comment-unresolved");
    item.tooltip = label;
    // Resolve through the SAME review flow the command palette uses (DRY).
    item.command = {
      command: "builderforce.humanRequests",
      title: vscode.l10n.t("Review request"),
      arguments: [a.id],
    };
    item.contextValue = "builderforceApproval";
    return item;
  }

  async getChildren(element?: InboxNode): Promise<InboxNode[]> {
    if (element) return [];
    if (!(await this.secrets.get(SECRET_KEY))) {
      this._pendingCount = 0;
      return [];
    }
    const all = await this.pending.get();
    // Refreshed meanwhile (signed out, another project): read what holds now.
    if (!all) return this.getChildren();

    const project = getSelectedProject();
    this.filtered = !!project;
    const approvals = project ? all.filter((a) => a.projectId === project.id) : all;
    this._pendingCount = approvals.length;
    // Unfiltered: resolve project names for the per-row labels (best-effort, cached).
    this.projectNameById = project ? new Map() : await getProjectNames(this.secrets);

    return approvals.length
      ? approvals.map((approval) => ({ kind: "approval" as const, approval }))
      : [{ kind: "empty" as const, label: vscode.l10n.t("Nothing needs you right now") }];
  }
}
