import * as vscode from "vscode";
import type { WorkspacePark } from "./workspacePark";
import type { WorkspaceParkInit } from "./workspaceParkInit";

/** The ONE wording of a parked workspace: the transport's error and the webview's gate both read it. */
export function workspaceParkMessage(park: WorkspacePark): string {
  const t = vscode.l10n.t;
  const http = park.status !== undefined ? ` — HTTP ${park.status}` : "";
  switch (park.reason) {
    case "unreachable":
      return t("BuilderForce couldn't switch to workspace #{0} (the server didn't answer{1}). Retrying automatically.", park.tenantId, http);
    case "editor_key_required":
      return t("Your editor key can only act in its own workspace (#{0}). Sign in again to work in workspace #{1}.", park.keyTenantId, park.tenantId);
    case "invalid_response":
      return t("BuilderForce couldn't switch to workspace #{0} (unexpected answer{1}). Retrying automatically.", park.tenantId, http);
    case "sign_in_required":
      return t("Your BuilderForce session expired, so workspace #{0} can't be reached{1}. Sign in again to continue.", park.tenantId, http);
  }
}

/** The `init` frame fragment: present only while a workspace is parked. */
export function initFramePark(park: WorkspacePark | undefined): { workspacePark?: WorkspaceParkInit } {
  return park ? { workspacePark: workspaceParkInit(park) } : {};
}

export function workspaceParkInit(park: WorkspacePark): WorkspaceParkInit {
  return {
    reason: park.reason,
    tenantId: park.tenantId,
    keyTenantId: park.keyTenantId,
    ...(park.status !== undefined ? { status: park.status } : {}),
    since: park.since,
    message: workspaceParkMessage(park),
    useWorkspaceLabel: vscode.l10n.t("Use workspace #{0}", park.keyTenantId),
  };
}
