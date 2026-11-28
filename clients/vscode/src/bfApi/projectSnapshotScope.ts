import type * as vscode from "vscode";
import { getApiKey, getBaseUrl } from "../gateway/gateway";
import { projectDataSnapshotKey, type ProjectDataSnapshots } from "../localFirst/projectDataSnapshots";
import { platformCapabilityAllows } from "../platform/platformPolicy";
import { platformHealth } from "./platformHealth";
import { selectedWorkspaceHint, workspaceTenantId } from "./session";

let store: ProjectDataSnapshots | undefined;

export function bindProjectDataSnapshots(snapshots: ProjectDataSnapshots): void {
  store = snapshots;
}

export async function projectSnapshotScope(secrets: vscode.SecretStorage, projectId: number) {
  if (!store) return undefined;
  const credential = await Promise.resolve(getApiKey(secrets)).catch(() => undefined);
  if (!credential) return undefined;
  const platform = getBaseUrl();
  const key = projectDataSnapshotKey({ platform, credential, workspace: selectedWorkspaceHint(), projectId });
  const tenantId = workspaceTenantId();
  if (tenantId !== undefined) {
    try {
      return { store, key, destination: {
        kind: "bound" as const, platformInstance: new URL(platform).origin, tenantId: String(tenantId), projectId: String(projectId),
      } };
    } catch { /* The credential-scoped snapshot can still serve an offline read. */ }
  }
  return { store, key };
}

export function projectSnapshotNetworkAllowed(): boolean {
  return platformCapabilityAllows("connected-feature") && platformHealth.state() === "online";
}

export function projectSnapshotSyncAllowed(): boolean {
  return projectSnapshotNetworkAllowed() && platformCapabilityAllows("synchronize");
}

export function projectSnapshotUnavailable(error: unknown): boolean {
  const status = (error as { status?: unknown } | undefined)?.status;
  if (typeof status === "number") return status === 502 || status === 503 || status === 504;
  const code = (error as { code?: unknown } | undefined)?.code;
  return error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError")
    || code === "PLATFORM_ACCESS_DENIED";
}
