/**
 * Wires the host stall monitor to its evidence at activation: the rolling CPU profiler (`stallProfiler.ts`, files under
 * global storage `diagnostics/`) and the in-memory stall history Copy diagnostics reads (`stallHistory.ts`). A profiler
 * that cannot start is REPORTED and the monitor still logs stalls, without a profile.
 */

import type * as vscode from "vscode";
import { messageOf } from "../shared/messageOf";
import { startStallMonitor } from "../run/stallMonitor";
import { logLine } from "./errorReporter";
import { recordStall } from "./stallHistory";
import { diagnosticsFolder, nodeProfilerSession, startStallProfiler, type StallProfiler } from "./stallProfiler";

export function registerStallDiagnostics(context: Pick<vscode.ExtensionContext, "globalStorageUri" | "subscriptions">): void {
  let profiler: StallProfiler | undefined;
  let disposed = false;
  const onError = (error: unknown): void => logLine(`[diagnostics] stall profiler: ${messageOf(error)}`);
  const monitor = startStallMonitor({
    log: logLine,
    record: recordStall,
    profiler: { capture: (maxMs) => (profiler ? profiler.capture(maxMs) : Promise.reject(new Error("the CPU profiler is not running"))) },
  });
  void nodeProfilerSession()
    .then(async (session) => {
      try {
        const started = await startStallProfiler({ session, dir: diagnosticsFolder(context.globalStorageUri.fsPath), onError });
        if (disposed) started.dispose(); else profiler = started;
      } catch (error) {
        session.disconnect();
        throw error;
      }
    })
    .catch((error: unknown) => logLine(`[diagnostics] stall profiler unavailable (stalls are logged without a profile): ${messageOf(error)}`));
  context.subscriptions.push({ dispose: () => { disposed = true; monitor.dispose(); profiler?.dispose(); } });
}
