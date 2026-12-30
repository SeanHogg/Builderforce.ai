/**
 * The editor's binding of the tenant-model download offer (`tenantModelOffer.ts`): a VS Code
 * information message with a Download action, the host's ONE provisioner (its progress
 * notification is already cancellable), and a tenant-rows refresh once the files land.
 * Loaded on first use so the decision logic stays free of `vscode`.
 */
import * as vscode from "vscode";
import { hostLog } from "../host/hostLog";
import { downloadNamedModel } from "./downloadModelAction";
import { modelRoleLabel } from "./modelRoleLabel";
import { createTenantModelOffer } from "./tenantModelOffer";
import { installedTenantModelRows } from "./tenantModelRows";

export const hostTenantModelOffer = createTenantModelOffer({
  notify: async (name, stage) => {
    const download = vscode.l10n.t("Download");
    // The stage is a role id (`plan`, `code`, …): the sentence names it in the person's language.
    const picked = await vscode.window.showInformationMessage(vscode.l10n.t("Download {0} to use it for {1}?", name, modelRoleLabel(stage)), download);
    return picked === download;
  },
  // The person said Download, so a refusal is told as the Download action tells it.
  provision: async (ref) => {
    const outcome = await downloadNamedModel(ref);
    return outcome === "invalid" ? "failed" : outcome;
  },
  onDownloaded: async (ref) => {
    // The download changed the store: re-read the rows so the model now counts as ready — with a
    // read that starts AFTER the download, never one already in flight from before it.
    await installedTenantModelRows()?.refreshAfterChange();
    hostLog(`[route] ${ref} is downloaded; stages opted into it use it from the next run.`);
  },
  log: hostLog,
});
