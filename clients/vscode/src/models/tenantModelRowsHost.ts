/**
 * The editor's binding of the tenant's own model rows (`tenantModelRows.ts`): read through
 * the signed-in API client (the current workspace), checked against the host bfi runtime's
 * machine store, and re-read when the session moves (a sign-in, a sign-out or re-key, a
 * workspace switch) and when the model picker opens (a model published since then shows up).
 * Whenever the rows change, the host runtime re-reads its cache so a downloaded tenant model
 * attaches the engine port.
 */
import type * as vscode from "vscode";
import { authed } from "../bfApi/transport";
import { onSessionChange } from "../bfApi/session";
import { createTenantModelRows, installTenantModelRows, type TenantModelRows } from "./tenantModelRows";

export interface TenantModelRowsHost {
  readonly rows: TenantModelRows;
  /** Re-read now (the picker opening, a publish): resolves once the rows are current. */
  refresh(): Promise<void>;
  dispose(): void;
}

export function installEditorTenantModelRows(
  secrets: vscode.SecretStorage,
  host: { store: { status(ref: string): Promise<"absent" | "ready"> }; refresh(): Promise<void> },
  report: (line: string) => void,
): TenantModelRowsHost {
  const rows = createTenantModelRows({
    fetchJson: (path) => authed(secrets, path, { asTenant: "current" }),
    status: (ref) => host.store.status(ref),
    report,
  });
  const uninstall = installTenantModelRows(rows);
  let disposed = false;
  const refresh = async (force: boolean): Promise<void> => {
    if (await rows.refresh(force)) await host.refresh();
  };
  const reportFailure = (e: unknown) => report(`[models] tenant models refresh failed: ${e instanceof Error ? e.message : String(e)}`);
  // The session moved: the old workspace's rows are not this one's.
  onSessionChange(() => {
    if (disposed) return;
    rows.reset();
    // The host re-reads even when the new workspace has no rows: the old ones are gone.
    void rows.refresh(true).then(() => host.refresh()).catch(reportFailure);
  });
  void refresh(false).catch(reportFailure);
  return {
    rows,
    refresh: () => refresh(true).catch(reportFailure),
    dispose() {
      disposed = true;
      uninstall();
    },
  };
}
