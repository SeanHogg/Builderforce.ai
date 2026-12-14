/**
 * Wires the host stall monitor to its evidence at activation: the rolling CPU profiler (`stallProfiler.ts`, files under
 * global storage `diagnostics/`) and the in-memory stall history Copy diagnostics reads (`stallHistory.ts`). The profiler
 * follows `builderforce.diagnostics.stallProfiler` live (`stallProfilerSwitch.ts`). A profiler that cannot start is REPORTED
 * and the monitor still logs stalls, without a profile.
 */

import * as vscode from "vscode";
import { messageOf } from "../shared/messageOf";
import { startStallMonitor } from "../run/stallMonitor";
import { logLine } from "./errorReporter";
import { recordStall } from "./stallHistory";
import { diagnosticsFolder, MIN_CAPTURE_INTERVAL_MS, nodeProfilerSession, startStallProfiler } from "./stallProfiler";
import { createStallProfilerSwitch, STALL_PROFILER_SETTING } from "./stallProfilerSwitch";

export function registerStallDiagnostics(context: Pick<vscode.ExtensionContext, "globalStorageUri" | "subscriptions">): void {
  const onError = (error: unknown): void => logLine(`[diagnostics] stall profiler: ${messageOf(error)}`);
  const profilerSwitch = createStallProfilerSwitch({
    enabled: () => vscode.workspace.getConfiguration(STALL_PROFILER_SETTING.section).get<boolean>(STALL_PROFILER_SETTING.key, false),
    start: async () => {
      const session = await nodeProfilerSession();
      try {
        return await startStallProfiler({ session, dir: diagnosticsFolder(context.globalStorageUri.fsPath), onError, minCaptureIntervalMs: MIN_CAPTURE_INTERVAL_MS });
      } catch (error) {
        session.disconnect();
        throw error;
      }
    },
    onUnavailable: (error) => logLine(`[diagnostics] stall profiler unavailable (stalls are logged without a profile): ${messageOf(error)}`),
  });
  const monitor = startStallMonitor({ log: logLine, record: recordStall, profiler: profilerSwitch.profiler });
  profilerSwitch.sync();
  context.subscriptions.push(
    { dispose: () => { monitor.dispose(); profilerSwitch.dispose(); } },
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(`${STALL_PROFILER_SETTING.section}.${STALL_PROFILER_SETTING.key}`)) profilerSwitch.sync(); }),
  );
}
