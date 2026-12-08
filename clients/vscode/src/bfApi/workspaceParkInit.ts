/**
 * What the `init` frame carries while a workspace is parked, so the webview can show the parked gate.
 * Import-free on purpose: the webview bundle types against it (`bridgeTypes.ts`), and the host
 * builds it (`workspaceParkMessage.ts`).
 */
/** The extension command that makes a workspace id the active one (registered in `extension.ts` over `applyWorkspace`). */
export const USE_WORKSPACE_COMMAND = "builderforce.useWorkspace";

export interface WorkspaceParkInit {
  reason: "unreachable" | "editor_key_required" | "invalid_response" | "sign_in_required";
  tenantId: number;
  keyTenantId: number;
  /** The HTTP status when the server answered. */
  status?: number;
  /** When the park began (epoch ms). */
  since: number;
  /** Localized, already filled in: the webview renders it as is. */
  message: string;
  /** Localized label of the "switch to the key's workspace" action. */
  useWorkspaceLabel: string;
}
