/**
 * The editor's Own Model wiring at activation (docs/specs/own-model.md §4, §4a), in ONE place:
 *
 *  - THE span poster (`ownModelSpanPoster.ts`) — the host's serve spans and the editor's route
 *    decisions — created and installed;
 *  - the host `bfi` runtime: a `local/bfi/…` pin keeps running locally with the chat panel closed
 *    (the host's own worker joins the page-engine bridge while a model file is cached), serving
 *    the tenant's own rows, whose files download through the signed-in API client and are
 *    verified against the artifact's manifest from the same listing;
 *  - the tenant's own model rows (`tenantModelRowsHost.ts`), read through the same session.
 *
 * Every install is disposed with the extension. `extension.ts` keeps only the call.
 */
import * as vscode from "vscode";
import nativeSource from "../../../../packages/bfi-node/SOURCE.json";
import wasmSource from "../../../../packages/bfi-web/SOURCE.json";
import { fetchAuthed } from "../bfApi/transport";
import { installedTenantModelRows, type TenantModelRows } from "../models/tenantModelRows";
import { installEditorTenantModelRows, type TenantModelRowsHost } from "../models/tenantModelRowsHost";
import type { HostPageEngineBridge } from "../panels/pageEngineBridge";
import { readOrDegrade, START_READ_BUDGET_MS } from "../shared/degradedRead";
import { firstNativeFailureOf, isAddonMismatch, nativeFailureLine } from "./nativeFailure";
import { createOwnModelSpanPoster, currentSpanWorkspace, installOwnModelSpanPoster } from "./ownModelSpanPoster";
import { installHostBfiRuntime, type HostBfiRuntime } from "./runtime";

export interface OwnModelHost {
  hostBfi: HostBfiRuntime;
  tenantModels: TenantModelRowsHost;
}

export function installOwnModelHost(
  context: Pick<vscode.ExtensionContext, "extension" | "extensionPath" | "globalState" | "globalStorageUri" | "secrets" | "subscriptions">,
  bridge: HostPageEngineBridge,
  report: (line: string) => void,
): OwnModelHost {
  const ownModelSpans = createOwnModelSpanPoster(report);
  context.subscriptions.push({ dispose: installOwnModelSpanPoster(ownModelSpans) });
  // Bound right below; the runtime reads it per call, never during its own install.
  let tenantModels: TenantModelRowsHost | undefined;
  let status: vscode.Disposable | undefined;
  context.subscriptions.push({ dispose: () => status?.dispose() });
  const hostBfi = installHostBfiRuntime({
    onActivity: (frame) => {
      status?.dispose();
      status = undefined;
      if (!frame?.backend) return;
      const source = frame.native ? nativeSource : wasmSource;
      const backend = frame.backend === "cpu" ? "CPU" : "GPU";
      const label = `BFI ${source.version} · ${source.commit.slice(0, 8)} · ${frame.native ? "N-API" : "WASM"} · ${backend}`;
      report(label);
      status = vscode.window.setStatusBarMessage(`$(pulse) ${label}`);
    },
    extensionPath: context.extensionPath,
    storagePath: context.globalStorageUri.fsPath,
    bridge,
    // The tenant's own models (`tenantModelRows.ts`), read per call.
    tenantRows: () => tenantModels?.rows.rows() ?? [],
    // A tenant model's files come through the signed-in API client; its serve span goes to the span ingest.
    tenantFetch: async (apiPath, init) => {
      const res = await fetchAuthed(context.secrets, apiPath, init);
      if (!res) throw new Error("not_signed_in");
      return res;
    },
    // Each file is verified against the artifact's manifest from the same listing, which the
    // store writes as the artifact's `manifest.json` (what `bfi ls` / `bfi serve` read).
    tenantManifest: (artifactId) => tenantModels?.rows.manifestOf(artifactId),
    postSpan: ownModelSpans,
    workspace: currentSpanWorkspace,
    report,
    // Every window logs it; the person is told once per extension version on this machine.
    onNativeFailure: (error) => {
      report(nativeFailureLine(error));
      if (!firstNativeFailureOf(context.extension.packageJSON.version as string, context.globalState, report)) return;
      void vscode.window.showWarningMessage(
        isAddonMismatch(error)
          ? vscode.l10n.t("Local models run slower in this window because the built-in engine did not load. Reinstall the extension to fix it.")
          : vscode.l10n.t("Local models run slower in this window because the built-in engine did not load."),
      );
    },
  });
  context.subscriptions.push({ dispose: () => hostBfi.dispose() });
  const rows = installEditorTenantModelRows(context.secrets, hostBfi, report);
  tenantModels = rows;
  context.subscriptions.push({ dispose: () => rows.dispose() });
  return { hostBfi, tenantModels: rows };
}

/**
 * Re-read the tenant's own models before the model picker lists them (one published since the
 * last read shows up), but never hold the picker on the network: past `budgetMs` (the run's
 * {@link START_READ_BUDGET_MS}) the picker opens on the last list and the read lands later.
 * The rows are THE installed instance (`installedTenantModelRows`), whose refresh also re-reads the host.
 */
export function refreshTenantModelsForPicker(
  budgetMs = START_READ_BUDGET_MS,
  log?: (line: string) => void,
  rows: Pick<TenantModelRows, "refresh"> | undefined = installedTenantModelRows(),
): Promise<void> {
  if (!rows) return Promise.resolve();
  return readOrDegrade("tenant models", async () => void (await rows.refresh(true)), budgetMs, undefined, "the picker lists the last tenant models", log);
}
