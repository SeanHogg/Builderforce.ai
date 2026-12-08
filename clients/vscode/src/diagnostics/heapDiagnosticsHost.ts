/**
 * The extension's heap diagnostics, wired once at activation (AE-G077): the cost meter's lines also go to the persisted rolling
 * `knowledge.log`, V8 is asked for a snapshot just before it runs out of heap, `builderforce.diagnostics.writeHeapSnapshot`
 * writes one on demand (the newest {@link SNAPSHOTS_KEPT} are kept), the heap gate's budget follows
 * `builderforce.knowledge.hostHeapBudgetMB`, and the gate reads the heap after each major GC. All of it under the extension's global
 * storage (`heap/` for the snapshots).
 */

import * as vscode from "vscode";
import { messageOf } from "../shared/messageOf";
import { knowledgeLogFile, sharedRollingLog } from "../knowledge/knowledgeRollingLog";
import { observeMajorGc, onHeapRefusal, setHostHeapBudget } from "../knowledge/hostHeapBudget";
import { refusalSnapshotPolicy } from "./refusalSnapshot";
import { useHeapCostSink } from "./heapCost";
import { AUTO_SNAPSHOT_PREFIX, heapFolder, installNearLimitSnapshot, nodeSnapshotFolder, SNAPSHOTS_KEPT, writeSnapshot } from "./heapSnapshots";
import { logLine, reportExtensionError } from "./errorReporter";

export const WRITE_HEAP_SNAPSHOT_COMMAND = "builderforce.diagnostics.writeHeapSnapshot";

/** The setting that sets the host heap gate's budget (MB of used heap). */
export const HOST_HEAP_BUDGET_SETTING = { section: "builderforce.knowledge", key: "hostHeapBudgetMB" } as const;

/** The setting that lets the host write one heap snapshot the first time the gate refuses (default on). */
export const SNAPSHOT_ON_REFUSAL_SETTING = { section: "builderforce.diagnostics", key: "snapshotOnHeapRefusal" } as const;

const MB = 1048576;

/** The budget in bytes a setting value names; undefined (the gate's default) for anything that is not a positive number. */
export const budgetBytesOfSetting = (mb: unknown): number | undefined => (typeof mb === "number" && Number.isFinite(mb) && mb > 0 ? Math.round(mb * MB) : undefined);

export function registerHeapDiagnostics(context: Pick<vscode.ExtensionContext, "globalStorageUri" | "subscriptions">): void {
  const storageDir = context.globalStorageUri.fsPath;
  const rolling = sharedRollingLog(knowledgeLogFile(storageDir), { onError: (error) => logLine(`[knowledge] log file: ${messageOf(error)}`) });
  useHeapCostSink((line) => rolling.append(`heap: ${line}`));
  // The snapshot V8 takes on the way down goes where Node puts it (its working or diagnostic directory); Copy diagnostics looks there too.
  const armed = installNearLimitSnapshot();
  logLine(`[diagnostics] near-heap-limit snapshot ${armed ? `armed (Node writes it to ${nodeSnapshotFolder()})` : "unavailable on this runtime"}`);
  // The gate's budget is the person's setting, read now and on every change.
  const applyBudget = (): void => setHostHeapBudget(budgetBytesOfSetting(vscode.workspace.getConfiguration(HOST_HEAP_BUDGET_SETTING.section).get<number>(HOST_HEAP_BUDGET_SETTING.key)));
  applyBudget();
  const stopGc = observeMajorGc((error) => logLine(`[diagnostics] post-GC heap reading unavailable: ${messageOf(error)}`));
  // Evidence at the moment of refusal: every refusal reaches the persisted log, and the first one also writes a snapshot.
  const record = (line: string): void => { rolling.append(line); logLine(`[diagnostics] ${line}`); };
  const snapshotOnRefusal = refusalSnapshotPolicy({
    write: (onPruneError) => writeSnapshot(heapFolder(storageDir), undefined, undefined, onPruneError, AUTO_SNAPSHOT_PREFIX),
    log: record,
    enabled: () => vscode.workspace.getConfiguration(SNAPSHOT_ON_REFUSAL_SETTING.section).get<boolean>(SNAPSHOT_ON_REFUSAL_SETTING.key, true),
    onWritten: (path) => { void vscode.window.showInformationMessage(vscode.l10n.t("The editor was low on memory, so a heap snapshot was saved to {0} for diagnosis.", path)); },
  });
  const stopRefusals = onHeapRefusal((refusal) => {
    record(`heap: refused op=${refusal.op} used=${Math.round(refusal.usedBytes / MB)}MB budget=${Math.round(refusal.budgetBytes / MB)}MB`);
    snapshotOnRefusal(refusal);
  });
  context.subscriptions.push(
    { dispose: () => { useHeapCostSink(undefined); stopGc(); stopRefusals(); } },
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(`${HOST_HEAP_BUDGET_SETTING.section}.${HOST_HEAP_BUDGET_SETTING.key}`)) applyBudget(); }),
    vscode.commands.registerCommand(WRITE_HEAP_SNAPSHOT_COMMAND, async () => {
      try {
        const path = await writeSnapshot(heapFolder(storageDir), undefined, undefined, (error) => logLine(`[diagnostics] heap snapshot retention (keeping ${SNAPSHOTS_KEPT}): ${messageOf(error)}`));
        void vscode.window.showInformationMessage(vscode.l10n.t("Heap snapshot written to {0}", path));
        return path;
      } catch (error) {
        void reportExtensionError(error, { operation: "write heap snapshot" });
        return undefined;
      }
    }),
  );
}
