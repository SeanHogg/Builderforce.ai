/**
 * Changing the workspace's model connections requires the Manager role, and testing one the Developer
 * role. The connections command and the connect flow say so here, so a refusal reads the same wherever it was met.
 */
import * as vscode from "vscode";
import type { ConnectionTestRefusal } from "@builderforce/provider-connect";
import { TenantRole, refusedRole } from "@builderforce/tenant-role";

/** Was this person refused because the action needs the Manager role? Any other 403 keeps its own words. */
export function isManagerRefusal(error: unknown): boolean {
  const { status, code, details } = (error ?? {}) as { status?: unknown; code?: unknown; details?: unknown };
  return refusedRole(status, code, details) === TenantRole.MANAGER;
}

/** Why a Test did not run, in the person's language; null when it ran, or failed for another reason. */
export function testRefusalText(refusal: ConnectionTestRefusal | undefined): string | null {
  switch (refusal) {
    case "developer_required": return vscode.l10n.t("Requires Developer role");
    case "cooldown": return vscode.l10n.t("This connection was tested a moment ago. Try again in a few seconds.");
    default: return null;
  }
}

/** What someone below that role reads when they try to change a connection. */
export function connectionsNeedManager(): string {
  return vscode.l10n.t("BuilderForce: only a workspace manager or owner can manage connections.");
}
