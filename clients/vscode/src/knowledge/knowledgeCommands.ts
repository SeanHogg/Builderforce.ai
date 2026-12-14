/**
 * The knowledge graph's editor entry points (PRD 38 §3.1, §4.7) — registered here so
 * `extension.ts` grows by one call:
 *
 *   - `builderforce.reviewFolder` — **Review with BuilderForce** on a folder in the
 *     explorer: the ONE composer, seeded with `/review <folder>` — the gate's
 *     `knowledge.review-dir` row opens the Visualizer for an explicit scan;
 *   - `builderforce.openKnowledgeGraph` `{ focus?, rootId? }` — the Visualization panel on
 *     its Knowledge view, focused (Open in graph chips, `/graph`);
 *   - linking: when the workspace is linked to a project (the selected project, now or at
 *     activation), every reviewed root queues its local snapshot for it once (the replica pump
 *     sends it in the background), and a queue left waiting by an earlier session resumes.
 */

import { knowledgeFolder } from "./knowledgeFolder";
import * as vscode from "vscode";
import { openWorkspace } from "../workspace/openWorkspace";
import { onProjectChange } from "../project/projectState";
import { configureDossierHost } from "./dossier/dossierHost";
import { dossierHostPorts } from "./dossier/dossierHostPorts";
import { configureVisualizerViewHost, showInVisualizer } from "./dossier/visualizerViewHost";
import { VisualizationPanel } from "../panels/visualizationPanel";
import { KNOWLEDGE_VIEW } from "./knowledgeDossierProtocol";
import { rootIdOfSourceRef } from "@builderforce/agent-tools/knowledge";
import { reviewArgumentOf, rootForPath, rootForRelative } from "./knowledgeRoots";
import { registerKnowledgePackCommands } from "./knowledgePackCommands";
import { configureKnowledgeHost, linkedProject, workspaceFolders } from "./knowledgeService";
import { pendingBinding, type PendingBinding } from "./pendingBinding";
import { configureExtractPool, disposeExtractPool } from "./review/extractPoolHost";
import { BuilderForceAuthProvider } from "../auth/auth";
import { resumeAuthPaused } from "./knowledgeReplica";
import { shutdownKnowledge } from "./folderKnowledge";
import { replicateReviewedRoots } from "./knowledgeReplicate";
import { registerL3RetryCommand } from "./l3RetryCommand";
import { recoverLeftoverSentinels } from "./l3SentinelRecovery";
import { directoryWalksStarted } from "./vscodeDirectorySource";
import { reportExtensionError } from "../diagnostics/errorReporter";
import { startTraceRecording } from "./traceRecording/recordingHost";

let pending: PendingBinding | undefined;

/** Call on every capability change: a selection made signed out binds when the link is granted. */
export function checkPendingKnowledgeBinding(): Promise<void> {
  return pending?.check() ?? Promise.resolve();
}

export function registerKnowledgeCommands(context: vscode.ExtensionContext): void {
  configureKnowledgeHost(context.workspaceState);
  // The code dossier and `visualizer.view` read the extension's secrets and open its panel: configured once, here.
  configureDossierHost(dossierHostPorts(context));
  configureVisualizerViewHost(async (frame) => {
    await VisualizationPanel.openKnowledge(context, { focus: frame.spec.highlight ?? [], ...(frame.rootId ? { rootId: frame.rootId } : {}) });
    VisualizationPanel.postToCurrent({ type: KNOWLEDGE_VIEW, ...frame });
  });
  // A sentinel the previous host left (it died mid-L3-pass) becomes a quarantine entry now, before any pass of this session begins.
  void recoverLeftoverSentinels(context.workspaceState, undefined, (_rootId, error) => { void reportExtensionError(error, { operation: "l3 sentinel adopt" }); }).catch((error: unknown) => { void reportExtensionError(error, { operation: "l3 sentinel recovery" }); });
  pending = pendingBinding({
    linkedTo: () => linkedProject()?.id,
    onLink: () => replicateReviewedRoots(context, true),
    onUnlink: async () => { await replicateReviewedRoots(context, false); },
  });
  // The review's extraction pool lives as long as the extension (started on the first review).
  configureExtractPool(context.extensionPath);
  registerKnowledgePackCommands(context);
  // The L3 crash guard's escape hatch, and its clean-shutdown clear (`l3RetryCommand.ts`).
  registerL3RetryCommand(context);
  // The trace recording is the extension's, not a panel's: a run outlives the panel that started it (and adopts one a reload left running).
  context.subscriptions.push(startTraceRecording(context));
  context.subscriptions.push(
    { dispose: disposeExtractPool },
    vscode.commands.registerCommand("builderforce.reviewFolder", async (uri?: unknown) => {
      const target = await knowledgeFolder(uri, vscode.l10n.t("Review with BuilderForce"));
      if (!target) return;
      const folders = workspaceFolders();
      const root = rootForPath(target.fsPath, folders);
      if (!root) {
        void vscode.window.showWarningMessage(vscode.l10n.t("BuilderForce reviews folders inside the open workspace."));
        return;
      }
      await openWorkspace(context, { kind: "seed", text: `/review ${reviewArgumentOf(root, folders)}` });
    }),
    vscode.commands.registerCommand("builderforce.openKnowledgeReview", (args?: { dir?: string }) => {
      const root = rootForRelative(args?.dir ?? "", workspaceFolders());
      return VisualizationPanel.openKnowledge(context, { focus: [], ...(root ? { rootId: root.rootId } : {}) });
    }),
    vscode.commands.registerCommand("builderforce.openKnowledgeGraph", (args?: { focus?: unknown; rootId?: unknown }) => {
      const focus = Array.isArray(args?.focus) ? args.focus.filter((f): f is string => typeof f === "string") : [];
      const rootId = typeof args?.rootId === "string" ? args.rootId : focus.map(rootIdOfSourceRef).find((r): r is string => !!r);
      // ONE path: the same `visualizer.view` the agent's `visualizer_show` tool and `/explain` use.
      return showInVisualizer({ title: vscode.l10n.t("Knowledge graph"), view: "map", ...(focus.length > 0 ? { highlight: focus } : {}), pieces: [] }, rootId).then(() => undefined);
    }),
    // The count of workspace walks started in this host: the perf gate asserts it stays 0 until the person starts a scan.
    vscode.commands.registerCommand("builderforce.diagnostics.walkCount", () => directoryWalksStarted()),
    // A selection change re-evaluates the link edge (the watcher owns it; never replicates directly).
    onProjectChange(() => { void pending?.check(); }),
    // A pump that paused because the token was refused resumes when the person signs in again.
    vscode.authentication.onDidChangeSessions((e) => {
      if (e.provider.id === BuilderForceAuthProvider.id) void resumeAuthPaused();
    }),
    // Queues are made durable and pumps stop with the extension (the queues resume on the next open); then the folders' SQLite connections close (one shared shutdown, also awaited by `deactivate`).
    { dispose: () => { void shutdownKnowledge(); } },
  );
  void pending.check();
}
