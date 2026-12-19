import * as vscode from "vscode";
import { worldPlaceLabels } from "./projectPageLabels";
import { openWorkspace } from "../workspace/openWorkspace";

import { PROJECT_PAGE_VIEWS, type ProjectPageView } from "./worldPlaceProtocol";

/** Human labels for the "Open Page…" picker, localized via vscode.l10n. */
export function projectPageChoices(): { view: ProjectPageView; label: string }[] {
  const labels = worldPlaceLabels();
  return PROJECT_PAGE_VIEWS.map(view => ({ view, label: labels[view + ".title"]! }));
}

export interface ProjectPlaceAction {
  kind: "open-task" | "run-task" | "brain" | "open-360" | "board" | "approvals";
  text?: string;
  task?: { id: number; key?: string; title: string; taskType?: "task" | "epic" | "gap" };
  ticket?: { kind: string; ref: string; title?: string; projectId?: number };
}

export async function projectPlaceAction(ctx: vscode.ExtensionContext, projectId: number, action: ProjectPlaceAction) {
  if (action.kind === "brain") return openWorkspace(ctx, { kind: "seed", text: action.text ?? "",
    ...(action.ticket ? { ticket: { ...action.ticket, projectId: action.ticket.projectId ?? projectId } } : {}) });
  if (action.kind === "approvals") return vscode.commands.executeCommand("builderforce.humanRequests");
  if (action.task && (action.kind === "open-task" || action.kind === "run-task")) {
    return vscode.commands.executeCommand(action.kind === "run-task" ? "builderforce.runTask" : "builderforce.startTaskSession", { kind: "task", task: action.task });
  }
}
