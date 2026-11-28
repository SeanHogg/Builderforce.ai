import * as vscode from "vscode";
import { platformHealth } from "../bfApi/platformHealth";
import { platformInferenceMode, platformPolicy, platformPolicyResolved } from "../platform/platformPolicy";
import { emitProductEvent } from "./productEvents";

const OFFLINE_SESSIONS = "builderforce.telemetry.offlineSessions";

/** Count an editor session once, when it first runs with the platform unavailable or disabled. */
export function trackOfflineSession(context: vscode.ExtensionContext): void {
  let ready = false;
  let counted = false;
  let disposed = false;
  const countIfOffline = (): void => {
    if (disposed || !ready || counted || !vscode.env.isTelemetryEnabled) return;
    if (platformInferenceMode() !== "local-only" && platformHealth.state() === "online") return;
    counted = true;
    const total = context.workspaceState.get<number>(OFFLINE_SESSIONS, 0);
    void Promise.resolve(context.workspaceState.update(OFFLINE_SESSIONS, total + 1)).catch(() => {});
    emitProductEvent("offline.session", { surface: "vscode" });
  };
  const stopHealth = platformHealth.subscribe(countIfOffline);
  const stopPolicy = platformPolicy().subscribe(countIfOffline);
  context.subscriptions.push(
    vscode.env.onDidChangeTelemetryEnabled(countIfOffline),
    { dispose() { disposed = true; stopHealth(); stopPolicy(); } },
  );
  void platformPolicyResolved().then(() => {
    ready = true;
    countIfOffline();
  });
}
