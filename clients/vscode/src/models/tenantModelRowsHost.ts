/**
 * The editor's binding of the tenant's own model rows (`tenantModelRows.ts`): read through
 * the signed-in API client (the current workspace), checked against the host bfi runtime's
 * machine store, and re-read when the session moves (a sign-in, a sign-out or re-key, a
 * workspace switch) and when the model picker opens (a model published since then shows up).
 * Whenever the rows change, the host runtime re-reads its cache so a downloaded tenant model
 * attaches the engine port.
 */
import type * as vscode from "vscode";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { authed } from "../bfApi/transport";
import { onSessionChange, workspaceTenantId } from "../bfApi/session";
import type { HostBfiRuntime } from "../hostBfi/runtime";
import { messageOf } from "../shared/messageOf";
import { createTenantModelRows, installTenantModelRows, type TenantModelRows } from "./tenantModelRows";
import { installEditorWorkspace } from "./workspaceModelOwner";
import { createWorkspaceProjects } from "./workspaceProjects";

export interface TenantModelRowsHost {
  readonly rows: TenantModelRows;
  /** Re-read now (the picker opening, a publish): resolves once the rows are current. */
  refresh(): Promise<void>;
  dispose(): void;
}

export function installEditorTenantModelRows(
  secrets: vscode.SecretStorage,
  host: { store: Pick<FileModelStore, "status"> } & Pick<HostBfiRuntime, "support" | "refresh" | "pushTenantTraces">,
  report: (line: string) => void,
): TenantModelRowsHost {
  const rows = createTenantModelRows({
    fetchJson: (path) => authed(secrets, path, { asTenant: "current" }),
    // Against the listing being read: the store's own rows are still the last published answer.
    status: (ref, snapshot) => host.store.status(ref, snapshot),
    support: (snapshot) => host.support(snapshot),
    tenantId: () => workspaceTenantId(),
    report,
  });
  let disposed = false;
  /** Re-read the rows; when they changed the host re-reads its cache too. */
  const refresh = async (asked: boolean): Promise<boolean> => {
    const changed = await rows.refresh(asked);
    if (changed) await host.refresh();
    return changed;
  };
  // The ONE installed instance: its `refresh` also re-reads the host, so a caller of the slot (the picker) needs no second holder.
  const uninstall = installTenantModelRows({ ...rows, refresh: (asked) => refresh(asked ?? false) });
  // Whose a model is (`workspaceModelOwner.ts`) is asked of the workspace these rows are read for.
  const projects = createWorkspaceProjects({
    tenantId: () => workspaceTenantId(),
    read: async (tenantId) => {
      const listed = await authed<{ projects?: Array<{ id: number }> }>(secrets, "/api/projects", { asTenant: tenantId });
      // No answer is not "no projects": that would settle whose a project's model is.
      if (!listed) throw new Error("the session could not be reached");
      return (listed.projects ?? []).map((p) => p.id);
    },
    report,
  });
  const uninstallWorkspace = installEditorWorkspace({ tenantId: () => workspaceTenantId(), hasProject: projects.hasProject, projectsRead: projects.isRead });
  const reportFailure = (e: unknown) => report(`[models] tenant models refresh failed: ${messageOf(e)}`);
  // The session moved: the old workspace's rows are not this one's.
  onSessionChange(() => {
    if (disposed) return;
    rows.reset();
    // Before the network read: a decode that starts meanwhile takes neither the ended session's minted
    // trace nor its workspace. One already running keeps both; its span is posted for that workspace or
    // refused (`ownModelSpanPoster.ts`). Not a full `host.refresh()`: with no rows it could detach the port and end a running answer.
    host.pushTenantTraces();
    // The host re-reads even when the new workspace has no rows: the old ones are gone.
    // Nobody asked for the models: the reset made them stale, so this reads them without asking the engine.
    void rows.refresh().then(() => host.refresh()).catch(reportFailure);
  });
  void refresh(false).catch(reportFailure);
  return {
    rows,
    refresh: () => refresh(true).then(() => undefined, reportFailure),
    dispose() {
      disposed = true;
      uninstall();
      uninstallWorkspace();
    },
  };
}
