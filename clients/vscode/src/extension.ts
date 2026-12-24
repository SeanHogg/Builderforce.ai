import * as os from "os";
import { createTimeBudgetedYield } from "@builderforce/agent-tools/time-budgeted-yield";
import { manageMcpServers } from "./tools/mcpServers";
import { setShipCatalogSecrets } from "./verify/editorShipPorts";
import { registerLocalConnections } from "./auth/localConnectionCommands";
import * as vscode from "vscode";
import { BuilderForceAuthProvider } from "./auth/auth";
import * as bfApi from "./bfApi";
import { syncSignedInContext, wireCapabilities } from "./tools/capabilityWiring";
import { promptSignInAgain, watchRejectedEditorKey } from "./auth/editorKeyGuard";
import { initActivity, trackVsix } from "./diagnostics/activity";
import { BuilderForcePanel } from "./panels/builderforcePanel";
import { openWorkspace } from "./workspace/openWorkspace";
import { configureWorkspaceSurfaces, notifyChatDeleted, notifyComposerCommands, refreshWorkspaceSurfaces } from "./workspace/workspaceSurface";
import { closeComposerLaunchers, composerCommandHost, RUN_COMPOSER_COMMAND, setLauncherReportSink } from "./composerCommands/host";
import { runRecordedComposerCommand } from "./composerCommands/recordedLineWiring";
import { registerChatView } from "./panels/chatView";
import type { WorldWorkRecord } from "./panels/worldPlaceProtocol";
import { projectPageChoices } from "./panels/worldPlaceActions";
import { registerRunAgentTool } from "./chat/runAgentTool";
import { registerChatSessions } from "./chat/chatSessions";
import { scanCodebase } from "./diagnostics/codebaseScan";
import { currentCapabilities } from "./tools/capabilityContext";
import { runWorkspaceScan } from "./workspace/workspaceScanRun";
import { upgradeBuilderforceScope } from "./workspace/upgradeScope";
import { registerConsolidateMemoryCommand } from "./memory/consolidateMemoryCommand";
import { builderforceScopes } from "./workspace/builderforceScopes";
import { afterWorkspaceScan, syncWorkspaceFacts } from "./workspace/workspaceFactsSync";
import { watchWorkspaceSymbols } from "./workspace/workspaceSymbolWatch";
import { workspaceSymbolIndex } from "./workspace/workspaceSymbols";
import { activateLocalLevers } from "./models/localLevers";
import { registerWorkspaceMcp } from "./workspace/registerWorkspaceMcp";
import { createBuilderforceApi, type BuilderforceApi } from "./api/builderforceApi";
import { getBaseUrl, getModels, getWebBaseUrl, getKimiCodeUnavailableReason, getLocalModelsConfig, SECRET_KEY, invalidateKimiInstallMemo } from "./gateway/gateway";
import { clearPersonalityBlockCache } from "./memory/personalityLimbic";
import { listLocalModels, localModelOptions, type LocalModel } from "./models/localModels";
import { resolveModelRoute, routeNeedsLocalModel, routeNeedsSpecificModel, routeRequiresSignIn } from "./models/modelRouting";
import { registerInferenceModeCommands, showNoLocalModelPrompt } from "./models/noLocalModelPrompt";
import { registerPipelineRouteReport } from "./models/pipelineRouteReport";
import { watchToolManifests } from "./prefetch/detectTools";
import { PERMISSION_MODE_SETTING } from "./platform/permissionMode";
import { InsightsController } from "./diagnostics/insights";
import { EvermindViewProvider } from "./panels/evermindView";
import { registerExperience } from "./experience/registerExperience";
import { registerModelStudio } from "./panels/modelStudioPanel";
import { VoiceMarketplaceViewProvider } from "./panels/voiceMarketplaceView";
import { DiagnosticsController } from "./diagnostics/diagnostics";
import { clearPlatformToolsCache } from "./platform/platformTools";
import { setGroundingSummary } from "./memory/grounding";
import { onDesktopStart, watchDesktopStarts } from "./context/desktopConnect";
import { registerWorkspace } from "./context/desktopContext";
import { bindModelPickStore, clearGatewayPick, onModelChange, setSelectedModel } from "./models/modelState";
import { applyModelPick } from "./models/modelPick";
import { modelChoiceLabels } from "./models/modelChoiceLabels";
// The model list itself: one builder for the composer `/` menu AND this picker.
import { buildModelItems, installStepDurability, modelCategoryLabel, type ChatModelSelection, type ModelCategory, type ModelChoiceLabels, NOT_SIGNED_IN } from "@seanhogg/builderforce-brain-embedded";
import { watchDroppedWorkspace } from "./workspace/workspaceDrop";
import { USE_WORKSPACE_COMMAND } from "./bfApi/workspaceParkInit";
import { SELECTED_TENANT_KEY, getSelectedProject, initProjectState, onProjectChange, setSelectedProject, type SelectedProject } from "./project/projectState";
import { clearLastSeenEverywhere } from "./knowledge/knowledgeLastSeenHost";
import { getProjectNames, invalidateProjectNames } from "./project/projectNames";
import { newAiProject } from "./projects/newAiProject";
import { createLocalProjectInteractive, createProjectInteractive } from "./projects/createProjectInteractive";
import { handlePlanLimit } from "./projects/planLimit";
import { collectPublishAssets, publishSite, PublishTooLargeError, resolveBuildFolder } from "./projects/publishSite";
import { ProjectsTreeProvider } from "./project/projectsTree";
import { SessionsTreeProvider, chatOfSessionNode, type SessionTreeNode } from "./sessions/sessionsTree";
import { InboxQuickActionsProvider, InboxTreeProvider } from "./tickets/inboxTree";
import { AttentionPoller, onLocalRunsChange, managerAttention } from "./diagnostics/attention";
import { confirmChatDelete } from "./chat/chatDeletion";
import { removeLocalChat } from "./chat/chatRemoval";
import { localChatOf, openableLocalChat, openServerChatOnWeb, type SessionChat } from "./sessions/sessionChats";
import { registerTaskActions } from "./tickets/taskActions";
import { ClosedTasksTreeProvider } from "./tickets/closedTasksTree";
import { createVsCodeRunHost } from "./brain/brainRunHostPorts";
import { createVsCodeLocalAgentRuns } from "./agents/localAgentRunPorts";
import { localAgentServices } from "./agents/localAgentServices";
import { watchAgentFlowSetting } from "./agents/agentFlowConfigWatch";
import type { LocalAgentRuns } from "./agents/localAgentWebviewRun";
import type { BrainRunHost } from "./brain/brainRunHostContract";
import { installRunRecovery } from "./run/installRunRecovery";
import { AuditExecution } from "./audit/auditExecution";
import { appUrl } from "./auth/auth";
import { MeetingsTreeProvider, joinMeetingInBrowser, joinMeetingNative, openMeetingsWeb, type MeetingItem } from "./meetings/meetings";
import { ProjectContextTreeProvider } from "./project/projectContextTree";
import { registerSidebarViews } from "./panels/sidebarViews";
import { PendingChangesController } from "./git/pendingChangesTree";
import { posixShellReport } from "@builderforce/agent-tools/node-posix-shell";
import { editWorkspaceHooks } from "./hooks/editorDirectives";
import { buildIdentityReport } from "./diagnostics/buildIdentityReport";
import { initErrorReporter, logLine, reportExtensionError, surfaceError } from "./diagnostics/errorReporter";
import { bindHostLogSink } from "./host/hostLog";
import { onLocalCredentialsChange } from "./auth/localProviderCredentials";
import { editorAccounts } from "./auth/providerConnect";
import { bindOutboxStorage, durableStepHost } from "./sync/outboxStorage";
import { bindLocalSuccessStorage } from "./localFirst/localSuccessStorage";
import { registerDeadLetterExport } from "./sync/deadLetterExport";
import { registerSyncSummary } from "./sync/registerSyncSummary";
import { BACKGROUND_BEAT_MS, extensionVersionOf, presenceNeedsOwnCall } from "./sync/editorPresenceHeaders";
import { registerPlatformHealthStatus } from "./platform/platformHealthStatus";
import { registerLocalWork } from "./localWork/registerLocalWork";
import { bindOutboxSendPermissionAtActivation } from "./chat/sendPermissionActivation";
import { installAuditClose } from "./audit/installAuditClose";
import { registerStallDiagnostics } from "./diagnostics/stallDiagnosticsHost";
// The SAME bundled-React HTML shell every other React surface here boots (the board,
// Project 360, the project pages, the Evermind sidebar view) — only its `<title>`
// differs. Used by the Visualization panel.
import { renderWebviewHtml } from "./panels/webviewShared";
import { VisualizationPanel } from "./panels/visualizationPanel";
import { installAgentWorld } from "./agentWorld/agentWorldSources";
import { watchAgentWorldInbox } from "./agentWorld/agentWorldConnectHost";
import { registerKnowledgeCommands } from "./knowledge/knowledgeCommands";
import { registerHeapDiagnostics } from "./diagnostics/heapDiagnosticsHost";
import { shutdownKnowledge } from "./knowledge/folderKnowledge";
import { allowsBackgroundPlatformRequests, bindPlatformPolicy, platformPolicy, platformPolicyResolved, platformRequestAccount, withPlatformAuthentication, outboxSendPermission as platformOutboxSendPermission } from "./platform/platformPolicy";
import { createBackgroundRequestBudget } from "./platform/backgroundRequestBudget";
import { platformHealth } from "./bfApi/platformHealth";
import { runNetworkDenialSelfCheck } from "./platform/networkDenialSelfCheck";
import { trackOfflineSession } from "./telemetry/offlineSession";
import { localBrainApplication } from "./localFirst/localFirstStore";
import { isTokenLimitError, showTokenLimitNotice } from "./dispatch/tokenLimitNotice";
import { installChatSync } from "./chat/chatSyncHost";
import { configurePolicyGatesPersistence, configurePolicyGatesReporter } from "./platform/policyGates";
import { createProjectDataSnapshots } from "./localFirst/projectDataSnapshots";
import { bindProjectDataSnapshots } from "./bfApi/projectSnapshotScope";
import { createPolicyGatesPersistence } from "./platform/policySnapshots";
import { installOwnModelHost, refreshTenantModelsForPicker } from "./hostBfi/installOwnModelHost";
import type { TenantModelRowsHost } from "./models/tenantModelRowsHost";
import { configureHostEmbedder } from "@builderforce/agent-tools/knowledge-index";
import { messageOf } from "./shared/messageOf";
import { createModelProvisioner, hostModelProvisioner } from "./hostBfi/provision";
import { provisionProgressReporter } from "./hostBfi/provisionProgress";
import { registerLocalServer } from "./localServer/registerLocalServer";
import { startWebLlmNativeConnector } from "./panels/webLlmNativeConnector";
import { hostPageEngines } from "./panels/pageEngineBridge";
import { killAllJobs } from "./tools/localShellJobs";
import { parseSyncId } from "@builderforce/local-first";

/** Pull a numeric Brain chat id out of a Sessions tree item or a raw id argument. */
/**
 * Which conversation a command argument means.
 *
 * The sidebar hands these commands a TREE NODE, and that node is no longer a bare
 * chat: conversations and boards are one list now, so a row wraps its source. The
 * node case goes through `chatOfSessionNode` rather than being unwrapped here, so the
 * tree keeps its own shape private and this stays "read an id from whatever I was
 * given".
 */
function chatIdOf(item: bfApi.BfBrainChat | number | string | SessionTreeNode | undefined): number | undefined {
  if (item == null) return undefined;
  if (typeof item === "number") return item;
  if (typeof item === "string") return parseSyncId(item) ?? undefined;
  const fromNode = chatOfSessionNode(item);
  if (fromNode) return fromNode.id;
  return typeof (item as bfApi.BfBrainChat).id === "number" ? (item as bfApi.BfBrainChat).id : undefined;
}

/** The title to seed a rename with, from either shape. */
function chatTitleOf(item: bfApi.BfBrainChat | number | string | SessionTreeNode | undefined): string {
  if (!item || typeof item !== "object") return "";
  return chatOfSessionNode(item)?.title ?? (item as bfApi.BfBrainChat).title ?? "";
}

type TaskNode = { kind: "task"; task: bfApi.BfTask };


/** The Work view's workspace + project rows; re-resolved after a workspace switch or
 *  platform write so the rows and the view header show the active workspace. */
let projectContext: ProjectContextTreeProvider | undefined;

/** Live builder-insights surface (status bar + tree); restarted on auth change. */
let insights: InsightsController | undefined;

/** The Evermind sidebar console; re-pushed init on project switch + auth change. */
let evermindView: EvermindViewProvider | undefined;
/** The tenant's own model rows (the host bfi engine serves them; the picker lists them). */
let tenantModels: TenantModelRowsHost | undefined;
let voiceMarketplaceView: VoiceMarketplaceViewProvider | undefined;

/** Security & compliance Diagnostics sidebar; re-fetched on auth/project change. */
let diagnostics: DiagnosticsController | undefined;

/** The Inbox view's Meetings group (upcoming/live video calls); refreshed on auth change. */
let meetings: MeetingsTreeProvider | undefined;

export function activate(context: vscode.ExtensionContext): Promise<BuilderforceApi> {
  const pause = createTimeBudgetedYield();
  // The ship-gate reviewer's OD-1 auto-switch reads the model catalog from SecretStorage;
  // hand it the storage now (logic lives in verify/editorShipPorts.ts).
  setShipCatalogSecrets(context.secrets);
  // Lever bucketing by install id, the symbol index's grammars, the local research model.
  activateLocalLevers(context);
  // Installs the fetch guard now; the policy RESOLVES after the signed-in read —
  // `platformPolicyResolved()`, which every platform call started below waits on.
  void bindPlatformPolicy(context, SECRET_KEY);
  // G27: once the guard is installed and the policy has resolved, self-verify the
  // network denial against the REAL guarded fetch path (not a separately-captured
  // nativeFetch). Non-blocking; the result lands on the BuilderForce output channel.
  void runNetworkDenialSelfCheck().catch((error) => logLine(`BuilderForce network-denial self-check: error — ${String(error)}`));
  registerInferenceModeCommands(context, () => refreshWorkspaceSurfaces());
  // `BuilderForce: Pipeline Route Report` — the router's last 30 days, from the local ledger.
  registerPipelineRouteReport(context);
  // PreFetch: the workspace's detected tools are forgotten when a manifest or lockfile changes.
  watchToolManifests(vscode.workspace, context.subscriptions);
  // G08: install the local audit-close path at activation. `AuditExecution.closeLocally`
  // now routes through `closeAuditLocally`, which recovers interrupted runs and refuses
  // the cloud launch, but the helper surface is only reachable once activation has
  // installed it. Install is idempotent and disposes to nothing — it wires no commands
  // and starts nothing — so it is safe beside the other policy bindings above.
  context.subscriptions.push(installAuditClose());
  return activateServices(context, pause);
}

async function activateServices(context: vscode.ExtensionContext, pause: () => Promise<void>): Promise<BuilderforceApi> {
  await pause();
  const webLlmConnector = startWebLlmNativeConnector(hostPageEngines).catch((error) => {
    logLine(`WebLLM native connector: ${messageOf(error)}`);
  });
  context.subscriptions.push({ dispose: () => void webLlmConnector.then((connector) => connector?.dispose()) });
  // The host's event loop is the bridge to every webview: a multi-second block makes
  // webview requests time out with no hint why. ONE stall monitor samples the loop and
  // writes a line to the output channel each time a stall crosses the threshold, so a
  // slow host is visible where it can actually be read.
  registerStallDiagnostics(context);
  // Own Model: the span poster, the host bfi runtime (a `local/bfi/…` pin runs with the chat
  // panel closed) and the tenant's own model rows (`hostBfi/installOwnModelHost.ts`).
  const ownModel = installOwnModelHost(context, hostPageEngines, logLine);
  const hostBfi = ownModel.hostBfi;
  tenantModels = ownModel.tenantModels;
  // The knowledge index's embedder is the declared chain's Bonsai over this host's native
  // engine (no addon ⇒ none: exact + lexical). Resolved per call, so the addon loads only
  // when the index first asks.
  configureHostEmbedder({
    engine: () => hostBfi.embedder(),
    stamp: () => hostBfi.embeddingModelStamp(),
    report: (error) => logLine(`[knowledge-index] embedder: ${messageOf(error)}`),
  });
  // Where the native `bfi` engine runs, Hybrid's first local-first turn with nothing
  // cached provisions a Bonsai it can serve (`hostBfi/provision.ts`) — whether it does is
  // read on that turn, so the addon is not loaded at activation.
  context.subscriptions.push({
    dispose: hostModelProvisioner.install(
      createModelProvisioner({
        available: () => hostBfi.native,
        store: hostBfi.store,
        support: () => hostBfi.support(),
        onReady: () => hostBfi.refresh(),
        // A tenant model is downloaded on first use through the same transfer and progress UI.
        rowOf: (ref) => tenantModels?.rows.rows().find((row) => row.ref === ref),
        report: provisionProgressReporter(),
      }),
    ),
  });
  // `bfi serve` for other tools on this machine (Start / Stop local model server).
  registerLocalServer(context);
  // G12: bind the policy's send permission into the durable outbox store HERE, beside the
  // fetch guard it comes from, so `builderforce.platform.synchronize` going off actually
  // stops sends. Without this the store's gate has no administrative source: the outboxes
  // in `activity.ts` / `bfApi.ts` / `gateway.ts` / `errorReporter.ts` are built at module
  // load, long before this point, and the step rows below install their host after it —
  // so the binding is not order-sensitive, but it must happen before any queued backlog is
  // replayed (`bindOutboxStorage` below does that). Until it runs the store is fail-closed.
  context.subscriptions.push(
    bindOutboxSendPermissionAtActivation(platformOutboxSendPermission),
  );
  // G09: a sign-out drops the in-memory gate cache. The durable snapshot must already
  // be the resolver's fallback, or managed records lose their policy. Same device id
  // localFirstStore mints — read it, never mint a second one here.
  await pause();
  const localFirst = localBrainApplication(context);
  bindProjectDataSnapshots(createProjectDataSnapshots(localFirst.store, localFirst.deviceId));
  configurePolicyGatesPersistence(createPolicyGatesPersistence(localFirst.store, {
    deviceId: localFirst.deviceId,
  }));
  configurePolicyGatesReporter(logLine);
  context.subscriptions.push({ dispose: platformPolicy().subscribe(() => refreshWorkspaceSurfaces()) });
  // PRD 36: once sync is turned on, this device's chats, transcripts and local-model
  // usage go to the account once. Inert until the `synchronize` capability is granted.
  const chatSync = installChatSync(context);
  context.subscriptions.push(chatSync);
  initProjectState(context.workspaceState);
  // The `world_report` tool reports into the Agent World hub, which is installed later in activation (assigned there).
  let reportToWorld: (raw: unknown) => void = () => { throw new Error("The Agent World is not ready yet."); };
  registerWorkspaceMcp(context, chatSync.synchronizeMemory, (raw) => reportToWorld(raw));
  wireCapabilities(context);
  // Gate the sidebar on auth before anything else registers: until this resolves the
  // key is falsy, so the login (Welcome) panel shows and the feature views stay hidden.
  void syncSignedInContext(context);
  // Empty provider so the Welcome view can render its viewsWelcome sign-in panel.
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider("builderforce.welcome", {
      getChildren: () => [],
      getTreeItem: () => new vscode.TreeItem(""),
    } satisfies vscode.TreeDataProvider<never>),
    // Keep the key fresh when auth changes out-of-band (e.g. the device-code flow
    // completing, or a sign-out in another window). Also re-push webview init: the
    // sidebar `when` clause reveals Evermind only AFTER this context flips, so a
    // refresh that ran before the view existed was a silent no-op and left the
    // panel on "Sign in" while the host already toasted "signed in".
    vscode.authentication.onDidChangeSessions((e) => {
      if (e.provider.id !== BuilderForceAuthProvider.id) return;
      void (async () => {
        await syncSignedInContext(context);
        bfApi.clearJwt();
        clearPlatformToolsCache();
        refreshAuthBoundSurfaces();
      })();
    }),
  );
  await pause();
  const tree = new SessionsTreeProvider(context.secrets, context);
  const projects = new ProjectsTreeProvider(context);
  const closedTasks = new ClosedTasksTreeProvider(context, projects);
  context.subscriptions.push(closedTasks);
  const inbox = new InboxTreeProvider(context.secrets);
  projectContext = new ProjectContextTreeProvider(context.secrets);

  // Cross-surface live-status poller: one fetch of `GET /api/runtime/attention`
  // feeds BOTH the Sessions and Project trees so a running / question-blocked
  // session lights up in lockstep with the web app and the board. Repaints the
  // two trees only when the surfaced state actually changes.
  const attention = new AttentionPoller(context.secrets);

  // Ambient "AI Manager" status bar item — the manager runs in the background
  // (cron + manual) across a project or the whole tenant, so a human in the editor
  // should see when it just acted without opening the web app. Rides the SAME
  // attention poll (manager cadence travels on that signal). Hidden until a manager
  // has actually run in this workspace. Clicking opens the web Manager tab.
  const OPEN_MANAGER_CMD = "builderforce.openManager";
  const managerStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90);
  managerStatus.command = OPEN_MANAGER_CMD;
  const updateManagerStatus = () => {
    const m = managerAttention();
    if (!m.lastRunAt) { managerStatus.hide(); return; }
    const agoMs = Date.now() - new Date(m.lastRunAt).getTime();
    const ago = agoMs < 60_000 ? vscode.l10n.t("just now")
      : agoMs < 3_600_000 ? vscode.l10n.t("{0}m ago", Math.floor(agoMs / 60_000))
      : agoMs < 86_400_000 ? vscode.l10n.t("{0}h ago", Math.floor(agoMs / 3_600_000))
      : vscode.l10n.t("{0}d ago", Math.floor(agoMs / 86_400_000));
    managerStatus.text = m.recentlyActive
      ? `$(compass) ${vscode.l10n.t("Manager active")}`
      : `$(compass) ${vscode.l10n.t("Manager · {0}", ago)}`;
    managerStatus.tooltip = vscode.l10n.t("AI Manager — last managed {0}. Click to open the Manager.", ago);
    managerStatus.show();
  };

  context.subscriptions.push(
    attention,
    managerStatus,
    vscode.commands.registerCommand(OPEN_MANAGER_CMD, () =>
      vscode.env.openExternal(vscode.Uri.parse(`${appUrl()}/projects?tab=manager`))),
    // "Create on Canvas" makes a NEW board from a prompt and opens the workspace at
    // its graph. "Open Chat" opens the SAME panel at its chat surface — one panel,
    // two entries, because a chat is the board with its graph stood down (see
    // `frontend/src/lib/canvasSurfaces.ts`).
    vscode.commands.registerCommand("builderforce.openCreateCanvas", async () => {
      const prompt = await vscode.window.showInputBox({
        title: vscode.l10n.t("Create on Canvas"),
        prompt: vscode.l10n.t("What do you want to build, compare, visualize, or automate?"),
        ignoreFocusOut: true,
      });
      if (prompt === undefined) return;
      try {
        const session = await bfApi.createCreationSession(context.secrets, prompt);
        trackVsix("navigation", { ref: `creation-session:${session.id}` });
        await openWorkspace(context, undefined, { surface: "graph", sessionId: session.id });
      } catch (error) {
        surfaceError(error, "command:openCreateCanvas",
          vscode.l10n.t("Could not create a Canvas session: {0}", (error as Error).message));
      }
    }),
    // The app workspace (files, run, Publish), the same surface the web Studio lens opens at.
    vscode.commands.registerCommand("builderforce.openAppWorkspace", async () => {
      try {
        await openWorkspace(context, undefined, { surface: "app" });
      } catch (error) {
        surfaceError(error, "command:openAppWorkspace",
          vscode.l10n.t("Could not open the app workspace: {0}", (error as Error).message));
      }
    }),
    vscode.commands.registerCommand("builderforce.openCreationSession", async () => {
      try {
        const sessions = await bfApi.listCreationSessions(context.secrets);
        const picked = await vscode.window.showQuickPick(sessions.map((session) => ({
          label: session.title,
          description: new Date(session.lastActivityAt).toLocaleString(),
          session,
        })), { title: vscode.l10n.t("Open Creation Session"), placeHolder: vscode.l10n.t("Choose a shared canvas") });
        if (picked) await openWorkspace(context, undefined, { surface: "graph", sessionId: picked.session.id });
      } catch (error) {
        surfaceError(error, "command:openCreationSession",
          vscode.l10n.t("Could not open Creation Sessions: {0}", (error as Error).message));
      }
    }),
    vscode.commands.registerCommand("builderforce.openWorldRecord", async (record: WorldWorkRecord) => {
      const value = record.kind === "chat" ? { ...record, runKey: await localChatOf(context, record.id) } : record;
      return VisualizationPanel.openPlace(context, { kind: "work", record: value });
    }),
    vscode.commands.registerCommand("builderforce.openCreationSessionItem", (session: bfApi.BfCreationSessionSummary) =>
      openWorkspace(context, undefined, { surface: "graph", sessionId: session.id })),
    attention.onDidChange(() => {
      // Live state moved: repaint the Sessions icons/"Running" from the held list at
      // once, and revalidate it (throttled — it repaints again only if the list moved).
      tree.repaint(); tree.refresh(); projects.refresh(); inbox.refresh(); updateManagerStatus();
      // Per-session chat tabs show the same live status as the Sessions rows, off the
      // same map — repaint them on the same signal (no second poller).
      BuilderForcePanel.refreshTabStatus();
    }),
    // The host-owned Brain loop reports its running / awaiting chats (the server can't
    // see them) — repaint the Sessions tree so they light up in lockstep. Local state,
    // so a repaint from the held list, never a refetch.
    onLocalRunsChange(() => { tree.repaint(); BuilderForcePanel.refreshTabStatus(); }),
    // Switching the active project re-scopes the attention query.
    onProjectChange(() => attention.refresh()),
  );
  attention.start();
  updateManagerStatus();

  // The Brain panel is the ONE chat surface — keep the sidebars live as it writes:
  // a new/renamed conversation refreshes the Sessions list; a platform-catalog write
  // (task/project/OKR) refreshes Project & Tasks; either may have started/answered a
  // run, so re-poll attention immediately rather than waiting for the next tick.
  // The Brain's agent loop runs HERE, in the extension host — a chat tab can be closed
  // or switched away from while its run carries on (see `brainRunHost.ts`).
  const onChatsChanged = () => { tree.refresh(); attention.refresh(); };
  const onPlatformWrite = () => {
    bfApi.invalidateTasks();
    projects.refresh();
    attention.refresh();
    projectContext?.refresh();
  };
  await pause();
  void installRunRecovery(context);
  // ONE LocalAgentRuns (its live and steer state stay in one place): the composer's turns and a sub-agent that names a local agent share it.
  let localAgentRuns: LocalAgentRuns | undefined;
  const runHost = createVsCodeRunHost(context, { onChatsChanged, onPlatformWrite, localModels: getLocalModelsConfig, localAgentRuns: () => localAgentRuns });
  activeRunHost = runHost;
  context.subscriptions.push({ dispose: () => runHost.dispose() });
  // The Agent World's one hub: fed by the run host's relay, the local ACP agents and the approval modal; the visualization panel replays and streams it.
  const agentWorld = installAgentWorld();
  context.subscriptions.push({ dispose: runHost.attach(agentWorld.runSink) }, { dispose: () => agentWorld.dispose() });
  VisualizationPanel.useAgentWorld(agentWorld.hub);
  // An outside agent's own reports: the workspace MCP `world_report` tool and the Claude Code hook's inbox.
  reportToWorld = agentWorld.report;
  context.subscriptions.push(watchAgentWorldInbox(agentWorld.report, logLine));
  // The shell's project switcher lists the workspace's projects and selects one the same way the canvas does.
  VisualizationPanel.useProjects({
    list: async () => [...(await getProjectNames(context.secrets))].map(([id, name]) => ({ id, name })),
    current: () => getSelectedProject()?.id,
    select: (projectId) => selectProjectById(context, projects, projectId),
  });
  // A launched workforce (in the launcher page) reports its events through the launch's report channel into the same hub.
  setLauncherReportSink(agentWorld.workforce);
  // A change in which local agents exist or are installed re-pushes init (the composer's agent picker) to every surface.
  context.subscriptions.push(localAgentServices(context).registry.onDidChange(() => refreshWorkspaceSurfaces()));
  configureWorkspaceSurfaces({
    runHost,
    localAgentRuns: (localAgentRuns = createVsCodeLocalAgentRuns(context, runHost, { onChatsChanged, onUpdate: agentWorld.acp.update, onTurnEnd: agentWorld.acp.end })),
    // The webview's bfi model store is a view of the host's file cache — one download.
    modelFiles: hostBfi.files,
    onChatsChanged,
    onPlatformWrite,
    onSelectProject: (projectId) => void selectProjectById(context, projects, projectId),
    openBoard: (sessionId) => void openWorkspace(context, undefined, { surface: "graph", sessionId }),
  });
  // The `/` menu's help model follows the workspace (folders, each folder's .builderforce/builderforce.json): re-pushed to every surface.
  await pause();
  const composer = composerCommandHost(context);
  context.subscriptions.push(
    composer.onDidChangeHelp(notifyComposerCommands),
    // IDE callers use the same folder, trust and confirmation rules as the chat composer.
    vscode.commands.registerCommand(RUN_COMPOSER_COMMAND, (line: unknown, chatId?: unknown) =>
      runRecordedComposerCommand(line, chatId, { host: composer, persistence: localBrainApplication(context).persistence, report: logLine })),
  );
  // BuilderForce in the editor's agent chat area (secondary sidebar), beside Chat /
  // Claude Code / Codex — the same workspace surface as the editor tab.
  registerChatView(context);
  // Restore the workspace the editor was last acting as (re-scopes the tenant JWT).
  const savedTenant = context.globalState.get<number>(SELECTED_TENANT_KEY);
  if (typeof savedTenant === "number") bfApi.setSelectedWorkspace(savedTenant);
  context.subscriptions.push(watchDroppedWorkspace(context, () => resetWorkspaceViews(projects)));
  // A workspace becoming (or ceasing to be) parked changes what the panels must say: re-push their init.
  context.subscriptions.push(new vscode.Disposable(bfApi.onWorkspaceParkChange(() => refreshWorkspaceSurfaces())));
  const auth = BuilderForceAuthProvider.register(context);
  // Storage + credential for the durable write outboxes (activity, error reports,
  // unsaved chat turns, run outcomes) — a backlog from the last session replays now.
  bindOutboxStorage(context);
  trackOfflineSession(context);
  // Where Hybrid's local-success predictor is kept (machine-wide: the models are this machine's),
  // and the authed transport its head federates over with the turn's project.
  bindLocalSuccessStorage(context, bfApi.bfApiRequest(context.secrets));
  installStepDurability(durableStepHost((chatId, rows) => localBrainApplication(context).persistence.sendMessages(chatId, rows)));
  // The ONE log surface, owned by errorReporter so any module can write to it and
  // so "log it" and "file it in Quality" can never drift apart.
  const output = initErrorReporter(context);
  // The vscode-free modules (`hostLog`) reach that channel only through this binding.
  context.subscriptions.push(new vscode.Disposable(bindHostLogSink(logLine)));
  // Before any surface resolves a route: the pick made before the reload is the pick now.
  bindModelPickStore(context.globalState);
  registerLocalConnections(context, refreshWorkspaceSurfaces);
  // The connected accounts create themselves on first use; warming them here only lets the
  // model lists show the account's models before the first turn. A credential arriving or
  // dropped re-pushes those lists.
  context.subscriptions.push(onLocalCredentialsChange(() => refreshWorkspaceSurfaces()));
  void editorAccounts(context.secrets).hydrate()
    .catch((error: unknown) => void reportExtensionError(error, { operation: "connectedAccounts.hydrate" }));

  // The `builderforce_runAgent` language-model tool (what the BuilderForce chat agent, `assets/agents/builderforce.agent.md`,
  // calls) + the dedicated session tab (proposed API, feature-detected — no-ops unless launched with --enable-proposed-api).
  context.subscriptions.push(registerRunAgentTool(context, runHost));
  const sessions = registerChatSessions(context, runHost);
  if (sessions) context.subscriptions.push(sessions);

  // Live builder-insights surface — status bar + tree fed by the gateway SSE
  // stream. Self-starts; auto-reconnects; hides itself when signed out.
  insights = new InsightsController(context);
  context.subscriptions.push(insights);

  // Evermind sidebar console — inspect what the active project's self-learning model
  // has learned and steer its training (seed / inference / learning / teacher / teach
  // from a transcript / learn-now), from the activity-bar sidebar.
  evermindView = new EvermindViewProvider(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(EvermindViewProvider.viewType, evermindView, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand("builderforce.refreshEvermind", () => evermindView?.triggerRefresh()),
  );

  const experience = registerExperience(context); // Teach-once skills, routines, phone approvals (src/experience)
  // The ONE Model Studio (UP-G006) as an editor panel; Teach recordings are one of its dataset sources (OWN-G008).
  registerModelStudio(context, () => experience.teachRows());

  // Voice marketplace sidebar — browse published voices and add one to your workspace
  // (the SAME <VoiceMarketplace> component the web mounts at /marketplace/voices).
  voiceMarketplaceView = new VoiceMarketplaceViewProvider(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VoiceMarketplaceViewProvider.viewType, voiceMarketplaceView),
    vscode.commands.registerCommand("builderforce.refreshVoiceMarketplace", () => voiceMarketplaceView?.triggerRefresh()),
  );

  // The Visualization panel — the board and the run's changes, in the editor area,
  // while the chat holds the sidebar: the two are read at once instead of traded
  // against each other in one view.
  //
  // It is a PANEL, not a sidebar view: it needs real estate. It opens in the active
  // editor column without taking focus (`VisualizationPanel`), so with the chat in the
  // sidebar the board fills the editor area instead of splitting the open file.
  //
  // `retainContextWhenHidden` matches every other bundled-React surface here (see
  // `WebviewPanelBase`): the code-change tree is fed live by the run, and losing it
  // because the user tabbed back to the chat would defeat the reason for the split.
  // The panel is created through `renderWebviewHtml` — the SAME shell the board,
  // Project 360 and the project pages boot — so the bundle, its CSP and its asset
  // wiring are identical; only the `<title>` differs.
  context.subscriptions.push(
    vscode.commands.registerCommand("builderforce.openVisualization", () => {
      // The class, not an inline `createWebviewPanel`: the webview posts `ready` at
      // module load, and only a panel that ANSWERS it ever leaves the boot screen.
      // See `src/panels/visualizationPanel.ts` for what was broken before this existed.
      return VisualizationPanel.open(context);
    }),
  );
  // The knowledge graph: Review with BuilderForce, Open in graph, upload on link (PRD 38).
  await pause();
  registerKnowledgeCommands(context);

  // Security & compliance Diagnostics — SOC 2, Architecture, Quality, and Privacy
  // & Data-Law audits run against the active project's repos, from the sidebar.
  // Audits run as Brain runs on the ONE run host, so they show in the panel like any chat.
  auditExecution = new AuditExecution(context, runHost);
  diagnostics = new DiagnosticsController(context, auditExecution);
  // Host heap diagnostics: heap cost lines in knowledge.log, a snapshot on the way to an out-of-memory exit, and the on-demand snapshot command.
  registerHeapDiagnostics(context);
  context.subscriptions.push(
    auditExecution,
    diagnostics,
    vscode.commands.registerCommand("builderforce.refreshDiagnostics", () => diagnostics?.refresh()),
    vscode.commands.registerCommand("builderforce.diagnostics.networkAccount", () => {
      const account = platformRequestAccount();
      void vscode.window.showInformationMessage(vscode.l10n.t("Platform requests: {0} attempted, {1} blocked.", account.attempted, account.blocked));
      return account;
    }),
    vscode.commands.registerCommand("builderforce.runDiagnostic", (row) => diagnostics?.run(row)),
    vscode.commands.registerCommand("builderforce.openDiagnosticReport", (row) => diagnostics?.openReport(row)),
  );

  // Meetings — upcoming/live video calls for the workspace, a group in the Inbox view.
  // Join in the browser (reliable camera) or natively in a VS Code webview.
  meetings = new MeetingsTreeProvider(context.secrets);
  context.subscriptions.push(
    vscode.commands.registerCommand("builderforce.joinMeetingBrowser", (item: MeetingItem) => joinMeetingInBrowser(item)),
    vscode.commands.registerCommand("builderforce.joinMeetingNative", (item: MeetingItem) => joinMeetingNative(context, item)),
    vscode.commands.registerCommand("builderforce.scheduleMeeting", () => openMeetingsWeb()),
  );

  // The merged sidebar views (Work, Inbox, Health), each composed from the providers above.
  context.subscriptions.push(registerSidebarViews({
    projectContext,
    sessions: tree,
    tasks: projects,
    closedTasks,
    approvals: inbox,
    meetings,
    quickActions: new InboxQuickActionsProvider(),
    insights,
    diagnostics,
  }));

  // Changes sidebar — what the agent (or you) changed and hasn't committed, with a
  // count badge and one click per file to the editor's own diff. Self-contained: it
  // registers its own view, commands and git subscription.
  context.subscriptions.push(new PendingChangesController(change => VisualizationPanel.openPlace(context, { kind: "changes", path: change?.path })));

  // Editor activity capture — heartbeats + file-open navigation feed the billable
  // timecard pipeline (source 'vscode'). Best-effort; no-op when signed out.
  context.subscriptions.push(initActivity());

  registerDeadLetterExport(context, localFirst.store);
  registerSyncSummary(context, localFirst.durableStore);
  registerPlatformHealthStatus(context);
  registerLocalWork(context, (localChatId) => activeRunHost?.chatClosed(localChatId));

  context.subscriptions.push(
    vscode.commands.registerCommand("builderforce.refreshInbox", () => { inbox.refresh(); meetings?.refresh(); }),
    // Work Inbox entry points — each hands the unified Brain a job to do with its
    // shared platform + git tools (one Brain, one tool catalog; no bespoke dashboards).
    vscode.commands.registerCommand("builderforce.reviewPullRequests", () =>
      openWorkspace(context, {
        kind: "seed",
        text: vscode.l10n.t("Review my open pull requests: use {0} to list them, summarize each PR's status and any failing CI checks, and flag anything stale or blocked so I can triage.", "repos.list_pull_requests"),
      }),
    ),
    vscode.commands.registerCommand("builderforce.fixErrors", () =>
      openWorkspace(context, {
        kind: "seed",
        text: vscode.l10n.t("Show my unresolved production errors using {0} (most impactful first). For the top one, get its details with {1}, then {2} the culprit and propose a fix.", "quality.list_error_groups", "quality.get_error_group", "search_code/read_file"),
      }),
    ),
    vscode.commands.registerCommand("builderforce.openPullRequest", () =>
      openWorkspace(context, {
        kind: "seed",
        text: vscode.l10n.t("Review my current changes with {0} and {1}, then commit them on a new branch, push, and open a pull request. Confirm the branch name and PR title with me first.", "git_status", "git_diff"),
      }),
    ),
    vscode.commands.registerCommand("builderforce.refreshInsights", () => insights?.refresh()),
    // Internal: repaint the server-backed Sessions list (after auth / chat writes).
    vscode.commands.registerCommand("builderforce.refreshSessions", () => tree.refresh()),
    vscode.commands.registerCommand("builderforce.newSession", () =>
      openWorkspace(context, { kind: "new" }),
    ),
    // The tree names a SERVER chat; the panel opens its local copy (`sessionChats.ts`).
    // A chat the editor does not continue (a colleague's, or no account) opens on the web.
    vscode.commands.registerCommand("builderforce.openSession", async (id: number | string, chat?: SessionChat) => {
      const serverId = chatIdOf(id);
      if (serverId == null) return openWorkspace(context, { kind: "new" });
      const chatId = chat ? await openableLocalChat(context, serverId, chat) : await localChatOf(context, serverId);
      if (chatId === undefined) return openServerChatOnWeb(serverId);
      return openWorkspace(context, { kind: "focus", chatId });
    }),
    vscode.commands.registerCommand("builderforce.selectProject", () => selectProject(context, projects)),
    vscode.commands.registerCommand("builderforce.createProject", () => createProject(context)),
    vscode.commands.registerCommand("builderforce.newAiProject", (typeId?: string) => newAiProject(context, () => ensureSignedIn(context), typeId)),
    vscode.commands.registerCommand("builderforce.createWorkspace", () => manageWorkspace(context, projects)),
    // The parked-workspace notice's "Use workspace #N" (internal; the picker above is the manual way).
    vscode.commands.registerCommand(USE_WORKSPACE_COMMAND, async (tenantId: number) => {
      await applyWorkspace(context, projects, tenantId);
      refreshWorkspaceSurfaces();
    }),
    // Bring-your-own MCP servers: the same owner-gated routes the web settings
    // panel drives, so a server registered from either surface serves both.
    vscode.commands.registerCommand("builderforce.registerMcpServer", async () => {
      await manageMcpServers(context.secrets, () => ensureSignedIn(context));
    }),
    vscode.commands.registerCommand("builderforce.refreshProjects", () => {
      bfApi.invalidateTasks();
      projects.refresh();
      projectContext?.refresh();
    }),
    // Project & Tasks view arrangement: Flat ⇄ Hierarchy (epic → child tasks),
    // plus group-by / sort / status-filter quick-picks.
    vscode.commands.registerCommand("builderforce.projectViewHierarchy", () => projects.setHierarchy(true)),
    vscode.commands.registerCommand("builderforce.projectViewFlat", () => projects.setHierarchy(false)),
    vscode.commands.registerCommand("builderforce.projectGroupBy", () => projects.pickGroupBy()),
    vscode.commands.registerCommand("builderforce.projectSortBy", () => projects.pickSortBy()),
    vscode.commands.registerCommand("builderforce.projectFilterStatus", () => projects.pickStatusFilter()),
    // "Needs attention" filter (blocked / overdue / stale) — paired on/off so the
    // toolbar icon reflects the active state, like hide-done and Flat⇄Hierarchy.
    vscode.commands.registerCommand("builderforce.projectFilterAttentionOn", () => projects.setNeedsAttention(true)),
    vscode.commands.registerCommand("builderforce.projectFilterAttentionOff", () => projects.setNeedsAttention(false)),
    // "Assigned to me" filter — paired on/off like the others.
    vscode.commands.registerCommand("builderforce.projectFilterMineOn", () => projects.setAssignedToMe(true)),
    vscode.commands.registerCommand("builderforce.projectFilterMineOff", () => projects.setAssignedToMe(false)),
    // Change a work-item's type from the tree: task⇄epic, or promote an epic to an OKR.
    vscode.commands.registerCommand("builderforce.convertTaskType", (node: TaskNode) =>
      convertTaskType(context, projects, node?.task),
    ),
    vscode.commands.registerCommand("builderforce.diagnose", async () => {
      output.clear();
      output.appendLine("BuilderForce connection diagnostics");
      output.appendLine("");
      output.appendLine(buildIdentityReport(context));
      // Whether this MACHINE can run the POSIX git scripts. Reported because its
      // absence used to surface only as a raw `cmd.exe` error inside one tool result,
      // which named neither the cause nor anything the reader could check.
      output.appendLine(posixShellReport());
      output.appendLine("");
      output.appendLine(await bfApi.diagnose(context.secrets));
      output.show(true);
    }),
    vscode.commands.registerCommand("builderforce.startTaskSession", (node: TaskNode) => {
      const t = node?.task;
      if (!t) return;
      // Open the unified Brain seeded for this task. The Brain has the shared platform
      // tools (tasks.get/update/…), so it can read + act on the task, not just chat.
      // Auto-link the work item so the chat is tied to it (epics/gaps use their own
      // ticket kind; everything else is a plain task).
      const projectId = getSelectedProject()?.id;
      const ticketKind = t.taskType === "epic" ? "epic" : t.taskType === "gap" ? "gap" : "task";
      openWorkspace(context, {
        kind: "task",
        task: { id: t.id, key: t.key, title: t.title, taskType: t.taskType, projectId },
        ticket: { kind: ticketKind, ref: String(t.id), title: t.title, projectId },
      });
    }),
    // Ticket row actions (set status / archive / restore / delete) for the Tasks and
    // Closed sections — owned by taskActions.ts.
    registerTaskActions(context, () => projects.refresh()),
    // Dispatch a PLATFORM run for the task (its assigned AgentHost / cloud agent) —
    // distinct from the local in-editor agent loop. Surfaces the run via a task session.
    vscode.commands.registerCommand("builderforce.runTask", (node: TaskNode) => {
      // Audited engagement signal: dispatching a run is billable activity.
      trackVsix("agent_run", { ref: node?.task ? `task:${node.task.id}` : undefined, weight: 2 });
      return runTask(context, projects, node?.task);
    }),
    // Log a meeting as PAID time (it's the worker's time) — prompts for minutes.
    vscode.commands.registerCommand("builderforce.logMeeting", async () => {
      const mins = await vscode.window.showInputBox({ prompt: "Meeting length in minutes", validateInput: (v) => (Number(v) > 0 ? null : "Enter a positive number") });
      if (!mins) return;
      const note = await vscode.window.showInputBox({ prompt: "Meeting note (optional)" });
      trackVsix("meeting", { durationSeconds: Math.round(Number(mins) * 60), ref: "meeting", metadata: note ? { note } : undefined });
      void vscode.window.showInformationMessage(`Logged a ${mins}-minute meeting as paid time.`);
    }),
    // Review the tenant's pending human-in-the-loop approvals and resolve them.
    vscode.commands.registerCommand("builderforce.humanRequests", (approvalId?: string) =>
      reviewHumanRequests(context, projects, approvalId),
    ),
    // The Board renders NATIVELY in a webview from bfApi data (not the embedded web
    // page) — reliable inside a VS Code webview where the /embed iframe is not.
    vscode.commands.registerCommand("builderforce.openBoard", async () => {
      const project = await ensureSelectedProject(context, projects);
      if (project) await VisualizationPanel.openPlace(context, { kind: "board", project: { id: project.id, name: project.name } });
    }),
    // Project 360 — the whole-picture management view (health wheel, missing items,
    // who's working / idle). Renders NATIVELY as a bundled React webview (the shared
    // <Project360View>, same hosting model as the Brain chat), fed by /api/projects/:id/360.
    vscode.commands.registerCommand("builderforce.openProject360", async () => {
      const project = await ensureSelectedProject(context, projects);
      if (project) await VisualizationPanel.openPlace(context, { kind: "health", project: { id: project.id, name: project.name } });
    }),
    // Open a list-shaped project page (Backlog, PRDs, …) — NATIVE bundled-React
    // webview screens (shared <ProjectListView>, same hosting model as the chat +
    // Project 360), each fed by its own REST endpoint. Replaces the retired /embed
    // "Open Page…" iframe picker, which never ran in the webview.
    vscode.commands.registerCommand("builderforce.openPage", async (view?: unknown) => {
      const choices = projectPageChoices();
      const pick = choices.find(choice => choice.view === view) ?? await vscode.window.showQuickPick(choices,
        { title: vscode.l10n.t("Open a BuilderForce page"), placeHolder: vscode.l10n.t("Manage your project without leaving the editor") },
      );
      if (!pick) return;
      const project = await ensureSelectedProject(context, projects);
      if (project) await VisualizationPanel.openPlace(context, { kind: pick.view, project: { id: project.id, name: project.name } });
    }),
    // Publish Site — upload the workspace's built dist/ folder to the same publish route the
    // Web IDE uses, so the app lands on its xxx.builderforce.ai subdomain.
    vscode.commands.registerCommand("builderforce.publishSite", () => publishWorkspaceSite(context, projects)),
    vscode.commands.registerCommand("builderforce.deleteSession", async (item: bfApi.BfBrainChat | string | SessionTreeNode) => {
      const id = chatIdOf(item);
      if (id == null) return;
      if (!(await confirmChatDelete(id, chatTitleOf(item)))) return;
      try {
        await bfApi.deleteBrainChat(context.secrets, id);
        tree.refresh();
        // The tree names the SERVER chat; the panel knows its local copy, if this machine has one.
        const localId = await localChatOf(context, id);
        // Stops the chat's runs first, then persists and notifies (`chatRemoval.ts`).
        if (localId !== undefined) await removeLocalChat("delete", localId, { runHost: activeRunHost, persistence: localBrainApplication(context).persistence, notifyChatDeleted });
      } catch (e) {
        surfaceError(e, "command:deleteSession", `BuilderForce: could not delete chat (${(e as Error).message}).`);
      }
    }),
    vscode.commands.registerCommand("builderforce.renameSession", async (item: bfApi.BfBrainChat | string | SessionTreeNode) => {
      const id = chatIdOf(item);
      if (id == null) return;
      const current = chatTitleOf(item);
      const title = await vscode.window.showInputBox({
        title: vscode.l10n.t("Rename chat"),
        prompt: vscode.l10n.t("New chat name"),
        value: current,
        ignoreFocusOut: true,
      });
      if (title === undefined) return;
      try {
        const renamed = title.trim() || vscode.l10n.t("New chat");
        await bfApi.renameBrainChat(context.secrets, id, renamed);
        // The local copy too: its next synced write carries its title, and must not undo this.
        const localId = await localChatOf(context, id);
        if (localId !== undefined) await localBrainApplication(context).persistence.updateChat(localId, { title: renamed });
        tree.refresh();
      } catch (e) {
        surfaceError(e, "command:renameSession", `BuilderForce: could not rename chat (${(e as Error).message}).`);
      }
    }),
    vscode.commands.registerCommand("builderforce.archiveSession", async (item: bfApi.BfBrainChat | string | SessionTreeNode) => {
      const chat = chatOfSessionNode(item);
      if (!chat) return;
      try {
        // The tree's Archive and its Delete are ONE server write: DELETE /api/brain/chats/:id
        // sets isArchived, and the server's list filters those out, so archiving a chat
        // is a change of view on the server — not a local flag the server knows nothing about.
        await bfApi.deleteBrainChat(context.secrets, chat.id);
        tree.archiveSession(`chat:${chat.id}`);
        tree.refresh();
        const localId = await localChatOf(context, chat.id);
        if (localId !== undefined) await removeLocalChat("archive", localId, { runHost: activeRunHost, persistence: localBrainApplication(context).persistence, notifyChatDeleted });
      } catch (e) {
        surfaceError(e, "command:archiveSession", `BuilderForce: could not archive chat (${(e as Error).message}).`);
      }
    }),
    vscode.commands.registerCommand("builderforce.unarchiveSession", async (item: bfApi.BfBrainChat | string | SessionTreeNode) => {
      const chat = chatOfSessionNode(item);
      if (!chat) return;
      tree.unarchiveSession(`chat:${chat.id}`);
      // The local copy leaves the archive too, so the panel lists it again and its next
      // synced write does not re-archive the chat.
      const localId = await localChatOf(context, chat.id);
      if (localId !== undefined) await localBrainApplication(context).persistence.updateChat(localId, { isArchived: false });
    }),
    vscode.commands.registerCommand("builderforce.toggleShowArchived", () => {
      tree.setShowArchived(!tree.showArchived);
    }),
    // THREE ids, ONE action: open the unified Brain — the same React <BrainTimeline>
    // + brain-embedded core as the web app, backed by the same server-side
    // /api/brain conversations. Local file edits run in the host via the tool bridge.
    //
    // They are not interchangeable CONTRIBUTIONS, which is why all three are still
    // registered: `editorChat` is the mascot button in the editor title bar, and
    // `openChat` is a back-compat alias kept for anyone whose keybinding or task
    // still names it. Only `openBrain` is contributed to the palette — the two
    // palette entries for one action were the duplication, not the ids.
    ...["builderforce.openBrain", "builderforce.openChat", "builderforce.editorChat"].map((id) =>
      vscode.commands.registerCommand(id, () => openWorkspace(context)),
    ),
    vscode.commands.registerCommand("builderforce.signIn", () => withPlatformAuthentication(() => signIn(context, auth))),
    vscode.commands.registerCommand("builderforce.signOut", () => signOut(context, auth)),
    // A stored key the gateway refuses signs the editor OUT (login panel back, Sign in
    // runs the real flow) instead of leaving "signed in" over empty panels.
    watchRejectedEditorKey(context.secrets, () => signOut(context, auth, { quiet: true })),
    vscode.commands.registerCommand("builderforce.pickModel", () => pickModel(context)),
    vscode.commands.registerCommand("builderforce.rescanCodebase", () => scanWorkspaceOnRequest(context)),
    registerConsolidateMemoryCommand(),
    // The committed `.builderforce/hooks.json` every run in this repository follows.
    vscode.commands.registerCommand("builderforce.editWorkspaceHooks", () =>
      editWorkspaceHooks(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? ""),
    ),
    vscode.commands.registerCommand("builderforce.openSettings", () =>
      vscode.commands.executeCommand("workbench.action.openSettings", "builderforce"),
    ),
    // A folder change drops the grounding of the folders it replaced. It starts NO scan: scanning is the person's action only
    // (the Visualizer's scan, `/scan`, `builderforce.rescanCodebase`).
    vscode.workspace.onDidChangeWorkspaceFolders(() => { setGroundingSummary(undefined); }),
    // Keep the find_symbol / file_outline definition index current as files change.
    ...watchWorkspaceSymbols(vscode.workspace),
    // Desktop started after the workspace was grounded: its repo map joins the next run.
    watchDesktopStarts(() => onDesktopStart(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath)),
    // Switching the active project re-pushes Brain init so an open chat's system
    // prompt (and new-chat scoping) tracks the current project without a reopen.
    // (The Work view relabels its own header from the same selection.)
    onProjectChange(() => {
      refreshWorkspaceSurfaces();
      evermindView?.refresh();
      // The workspace digest belongs in the project the user is now working in.
      void syncWorkspaceFacts(context.secrets);
    }),
    // A manual model pick re-pushes Brain init so an open chat switches immediately
    // (parity with project change; the chat turn re-resolves per turn).
    onModelChange(() => refreshWorkspaceSurfaces()),
    // Changing the permission setting has to reach an ALREADY-OPEN panel. The
    // chat turn re-reads it per turn, so without this the two surfaces disagree for
    // as long as the panel stays open — which is the whole failure this seam exists to
    // prevent, just delayed.
    vscode.workspace.onDidChangeConfiguration((e) => {
      // The picture caps ride `init` too, so an open panel prepares the next picture with them.
      if (e.affectsConfiguration(PERMISSION_MODE_SETTING) || e.affectsConfiguration("builderforce.images") || e.affectsConfiguration("builderforce.history")) refreshWorkspaceSurfaces();
      // Local-model settings changed: re-discover the Kimi Code install on the next read.
      if (e.affectsConfiguration("builderforce.localModels")) invalidateKimiInstallMemo();
    }),
    watchAgentFlowSetting(refreshWorkspaceSurfaces),
  );

  // No scan at activation: the codebase is scanned only when the person asks (see `scanWorkspaceOnRequest`).

  // Track this VS Code coder-agent connection (human-in-the-loop) via heartbeat, and
  // on the same cadence poll for newly-assigned work so a ticket assigned on the web
  // board is delivered to the editor (tracked HITL). One timer for both (DRY).
  //
  // Fifteen minutes, not five: five is exactly the database's autosuspend window, so an
  // editor merely left open kept it awake around the clock. Nothing reads
  // `vscode_connections.last_seen_at` against a staleness threshold (it orders the
  // connections list and feeds engagement), and coming back to the window re-checks
  // assigned work at once, so a returning person still sees a new assignment promptly.
  await pause();
  activateConnectionRefresh(context, projects);
  const api = createBuilderforceApi({
    getBaseUrl,
    getWebUrl: getWebBaseUrl,
    isSignedIn: async () => Boolean(await context.secrets.get(SECRET_KEY)),
    onDidChangeSessions: vscode.authentication.onDidChangeSessions,
  });
  context.subscriptions.push(api);
  return api;
}

function activateConnectionRefresh(context: vscode.ExtensionContext, projects: ProjectsTreeProvider): void {
  const BEAT_MS = BACKGROUND_BEAT_MS;
  const ASSIGNMENT_GAP_MS = 5 * 60_000;
  const presence = createBackgroundRequestBudget();
  const assignments = createBackgroundRequestBudget();
  let ready = false;
  let disposed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const allowed = () => ready && !disposed && allowsBackgroundPlatformRequests();
  const refreshAssignments = () => {
    void assignments.run(allowed, ASSIGNMENT_GAP_MS, () => pollAssignedTasks(context, projects)).catch(() => {});
  };
  const refresh = () => {
    void presence.run(allowed, BEAT_MS, () => heartbeat(context)).catch(() => {});
    refreshAssignments();
  };
  const stopTimer = () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  };
  const applyPolicy = () => {
    if (!allowed()) return stopTimer();
    if (timer) return;
    refresh();
    timer = setInterval(refresh, BEAT_MS);
  };
  const unsubscribe = platformPolicy().subscribe(applyPolicy);
  context.subscriptions.push(
    vscode.window.onDidChangeWindowState((state) => { if (state.focused) refreshAssignments(); }),
    { dispose() { disposed = true; unsubscribe(); stopTimer(); } },
  );
  void platformPolicyResolved().then(() => {
    ready = true;
    applyPolicy();
  });
}

async function heartbeat(context: vscode.ExtensionContext): Promise<void> {
  if (!allowsBackgroundPlatformRequests()) return;
  // While chat sync is granted its 15-minute pass carries presence (editorPresenceHeaders.ts): ONE call,
  // not two. This standalone beat is only for an editor whose sync is switched off.
  if (!presenceNeedsOwnCall(platformPolicy().allows("synchronize"))) return;
  await bfApi.connect(context.secrets, os.hostname(), extensionVersionOf(context));
}

/** globalState key: the assigned-task ids we've already announced, so a poll only
 *  notifies on newly-assigned work (and re-notifies if a task is unassigned then
 *  reassigned). `undefined` = never polled on this machine → seed silently. */
const ASSIGNED_SEEN_KEY = "builderforce.assignedTaskIdsSeen";

/**
 * Deliver assigned work to the editor: fetch the open tasks assigned to the signed-in
 * user and raise a notification for any that appeared since the last poll. The FIRST
 * poll on a machine seeds the seen-set silently so we don't announce the whole existing
 * backlog. "Show my tasks" flips the Projects & Tasks tree to its assigned-to-me filter.
 */
async function pollAssignedTasks(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
): Promise<void> {
  if (!allowsBackgroundPlatformRequests()) return;
  const assigned = await bfApi.listAssignedTasks(context.secrets);
  if (assigned === undefined) return; // unreadable (outage) ≠ empty: leave the seen-set alone
  const currentIds = assigned.map((t) => t.id);
  const prev = context.globalState.get<number[]>(ASSIGNED_SEEN_KEY);
  await context.globalState.update(ASSIGNED_SEEN_KEY, currentIds);
  if (prev === undefined) return; // first run — seed silently

  const prevSet = new Set(prev);
  const fresh = assigned.filter((t) => !prevSet.has(t.id));
  if (fresh.length === 0) return;

  projects.refresh();
  const msg =
    fresh.length === 1
      ? vscode.l10n.t('BuilderForce: “{0}” was assigned to you.', fresh[0]!.title)
      : vscode.l10n.t('BuilderForce: {0} tasks were assigned to you.', String(fresh.length));
  const show = vscode.l10n.t('Show my tasks');
  const action = await vscode.window.showInformationMessage(msg, show);
  if (action === show) {
    projects.setAssignedToMe(true);
    await vscode.commands.executeCommand('builderforce.work.focus');
  }
}

/**
 * Gate a command on being signed in. Prompts once (Sign In → runs the sign-in flow)
 * and returns false when there's no stored editor key, so the caller can bail. The
 * one shared guard for every command that needs the tenant JWT.
 */
async function ensureSignedIn(context: vscode.ExtensionContext): Promise<boolean> {
  if (await context.secrets.get(SECRET_KEY)) return true;
  const action = await vscode.window.showInformationMessage(
    "Sign in to your BuilderForce workspace first.",
    "Sign In",
  );
  if (action === "Sign In") void vscode.commands.executeCommand("builderforce.signIn");
  return false;
}

/** The selected project, asking the user to pick one first when none is selected. */
async function ensureSelectedProject(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
): Promise<SelectedProject | undefined> {
  if (!getSelectedProject()) await selectProject(context, projects);
  return getSelectedProject();
}

async function publishWorkspaceSite(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
): Promise<void> {
  const project = await ensureSelectedProject(context, projects);
  if (!project) return;
  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri;
  let buildFolder = workspace ? await resolveBuildFolder(vscode.workspace.fs, workspace) : undefined;
  if (!buildFolder) {
    const picked = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, defaultUri: workspace });
    buildFolder = picked?.[0];
  }
  if (!buildFolder) {
    void vscode.window.showWarningMessage(vscode.l10n.t("No build output found. Run your build (for example npm run build) and try again."));
    return;
  }
  const folder = buildFolder;
  const noBuildOutput = vscode.l10n.t("No build output found. Run your build (for example npm run build) and try again.");
  try {
    const result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: vscode.l10n.t("Publishing site…") },
      async () => {
        const assets = await collectPublishAssets(vscode.workspace.fs, folder);
        // An empty build folder is caught here, before any upload.
        if (!assets.length) throw new Error(noBuildOutput);
        return publishSite(context.secrets, project.id, assets);
      },
    );
    if (!result) {
      void vscode.window.showWarningMessage(vscode.l10n.t("Sign in to BuilderForce to publish your site."));
      return;
    }
    const open = vscode.l10n.t("Open");
    const choice = await vscode.window.showInformationMessage(vscode.l10n.t("Published to {0}", result.url), open);
    if (choice === open) void vscode.env.openExternal(vscode.Uri.parse(result.url));
  } catch (e) {
    const detail = e instanceof PublishTooLargeError
      ? vscode.l10n.t("The build output is too large to publish from the editor ({0}).", e.message)
      : (e as Error).message;
    void vscode.window.showErrorMessage(vscode.l10n.t("Publish failed: {0}", detail));
  }
}

async function selectProject(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
): Promise<void> {
  if (!(await ensureSignedIn(context))) return;
  let list: bfApi.BfProject[];
  try {
    list = await bfApi.listProjects(context.secrets);
  } catch (e) {
    void reportExtensionError(e, { operation: "projects:list" });
    const action = await vscode.window.showErrorMessage(
      `BuilderForce: could not load projects — ${(e as Error).message}`,
      "Diagnose",
    );
    if (action === "Diagnose") void vscode.commands.executeCommand("builderforce.diagnose");
    return;
  }
  // No projects yet → go straight to creation (the user needs one to manage tasks).
  if (!list.length) {
    await createProject(context);
    return;
  }
  const CREATE = "$(add) Create new project…";
  const pick = await vscode.window.showQuickPick(
    [
      { label: CREATE, id: -1, name: "" },
      ...list.map((p) => ({ label: p.name, description: p.key ?? "", id: p.id, name: p.name })),
    ],
    { title: "Select a BuilderForce project", placeHolder: "Associate this editor with a project" },
  );
  if (!pick) return;
  if (pick.id === -1) {
    await createProject(context);
    return;
  }
  applySelectedProject(projects, { id: pick.id, name: pick.name });
}

/**
 * THE way the editor's active project changes — the QuickPick, a create, and a pick
 * made on the canvas all land here, so the tasks cache and the tree cannot be
 * refreshed by one path and forgotten by another.
 */
function applySelectedProject(projects: ProjectsTreeProvider, project: SelectedProject | undefined): void {
  setSelectedProject(project);
  if (project) bfApi.invalidateTasks(project.id);
  projects.refresh();
}

/** A pick from the canvas, which knows the id but not the name the sidebar shows. */
async function selectProjectById(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
  projectId: number | null,
): Promise<void> {
  if (projectId == null) {
    if (getSelectedProject()) applySelectedProject(projects, undefined);
    return;
  }
  if (getSelectedProject()?.id === projectId) return;
  let name = (await getProjectNames(context.secrets)).get(projectId);
  if (name == null) {
    // Created since the names were cached — the canvas can adopt a project it just made.
    invalidateProjectNames();
    name = (await getProjectNames(context.secrets)).get(projectId);
  }
  if (name == null) return; // not a project in this workspace
  applySelectedProject(projects, { id: projectId, name });
}

/** Create a project in the current workspace and select it (the onboarding step a
 *  user needs before they can manage tasks). The shared flow is `createProjectInteractive`. */
async function createProject(context: vscode.ExtensionContext): Promise<void> {
  await platformPolicyResolved();
  if (!(await context.secrets.get(SECRET_KEY)) || !platformPolicy().allows("connected-feature") || platformHealth.state() === "unreachable") {
    await createLocalProjectInteractive(context);
    return;
  }
  await createProjectInteractive(context);
}

/**
 * In-editor workspace (tenant) picker: list the user's workspaces, switch between them,
 * or create one — list/create via the person-level /api/tenants, switch via
 * /api/vscode/tenants/:id/token. Degrades to the web onboarding deep-link on failure.
 */
async function manageWorkspace(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
): Promise<void> {
  if (!(await ensureSignedIn(context))) return;

  let workspaces: bfApi.BfWorkspace[];
  try {
    workspaces = await bfApi.listWorkspaces(context.secrets);
  } catch {
    // Endpoint not deployed / unreachable → fall back to the web onboarding.
    void openWorkspaceWeb();
    return;
  }

  const current = context.globalState.get<number>(SELECTED_TENANT_KEY);
  const CREATE = -1;
  const pick = await vscode.window.showQuickPick(
    [
      { label: "$(add) Create new workspace…", id: CREATE, description: "" },
      ...workspaces.map((w) => ({
        label: `${w.id === current ? "$(check) " : ""}${w.name}`,
        description: w.role ?? "",
        id: w.id,
      })),
    ],
    { title: "BuilderForce workspace", placeHolder: "Switch to or create a workspace" },
  );
  if (!pick) return;
  if (pick.id === CREATE) {
    await createWorkspaceFlow(context, projects);
    return;
  }
  await applyWorkspace(context, projects, pick.id);
}

/** Prompt for a name, create the workspace, and switch to it. */
async function createWorkspaceFlow(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
): Promise<void> {
  const name = await vscode.window.showInputBox({
    title: "Create BuilderForce workspace",
    prompt: "Name your workspace (organisation / team)",
    placeHolder: "e.g. Acme Inc, My Team",
    ignoreFocusOut: true,
    validateInput: (v) => (v.trim() ? undefined : "A workspace name is required"),
  });
  if (!name?.trim()) return;
  try {
    const ws = await bfApi.createWorkspace(context.secrets, name.trim());
    await applyWorkspace(context, projects, ws.id);
    vscode.window.showInformationMessage(`BuilderForce: created workspace “${ws.name}”.`);
  } catch (e) {
    const message = (e as Error).message;
    if (/HTTP 404/.test(message)) {
      void openWorkspaceWeb();
      return;
    }
    vscode.window.showErrorMessage(`BuilderForce: could not create workspace (${message}).`);
  }
}

/** Make `tenantId` the active workspace: re-scope the token, reset project/task state
 *  (projects are per-workspace), and refresh the views. */
async function applyWorkspace(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
  tenantId: number,
): Promise<void> {
  bfApi.setSelectedWorkspace(tenantId);
  await context.globalState.update(SELECTED_TENANT_KEY, tenantId);
  resetWorkspaceViews(projects);
}

/** Projects and tasks belong to a workspace: reset them and refresh the views. */
function resetWorkspaceViews(projects: ProjectsTreeProvider): void {
  bfApi.invalidateTasks();
  setSelectedProject(undefined); // projects belong to a workspace — pick one in the new one
  projects.refresh();
  projectContext?.refresh();
}

/** Workspace onboarding on the web (fallback when the in-editor endpoints are absent). */
function openWorkspaceWeb(): Thenable<boolean> {
  return vscode.env.openExternal(vscode.Uri.parse(`${getWebBaseUrl()}/tenants`));
}

/**
 * Change a work-item's TYPE from the tree (task ⇄ epic, or promote to an OKR
 * Objective). Promoting an epic to an OKR moves it off the board onto the OKRs tab
 * (and satisfies the project's 360 direction), so we confirm that first. Server-side
 * `POST /api/tasks/:id/convert-type` re-links children + scopes the new objective.
 */
async function convertTaskType(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
  task?: bfApi.BfTask,
): Promise<void> {
  if (!task) return;
  const isEpic = task.taskType === "epic";
  const choices: { label: string; target: "task" | "epic" | "objective" }[] = [
    { label: vscode.l10n.t("Promote to OKR objective"), target: "objective" },
    isEpic
      ? { label: vscode.l10n.t("Convert to task"), target: "task" }
      : { label: vscode.l10n.t("Convert to epic"), target: "epic" },
  ];
  const pick = await vscode.window.showQuickPick(choices, {
    title: vscode.l10n.t("Change type — {0}", task.key ?? task.title),
  });
  if (!pick) return;
  if (pick.target === "objective") {
    const ok = await vscode.window.showWarningMessage(
      vscode.l10n.t("Promote this item to an OKR objective? Its child tasks are re-linked to the new objective and it leaves the board."),
      { modal: true },
      vscode.l10n.t("Promote"),
    );
    if (!ok) return;
  }
  const done = await bfApi.convertTaskType(context.secrets, task.id, pick.target);
  if (!done) {
    vscode.window.showErrorMessage(vscode.l10n.t("BuilderForce: could not change the item's type."));
    return;
  }
  bfApi.invalidateTasks(getSelectedProject()?.id);
  bfApi.invalidateObjectives(getSelectedProject()?.id);
  projects.refresh();
  vscode.window.showInformationMessage(vscode.l10n.t("BuilderForce: {0} → {1}", task.key ?? "item", pick.target));
}

/**
 * Dispatch a PLATFORM execution run for `task` to its assigned AgentHost / cloud agent
 * (POST /api/runtime/executions — the same path the web app uses). This is NOT the local
 * in-editor agent: it hands the task to the platform runtime. After a successful dispatch
 * we open (or reattach) the task's chat session, which polls the execution trace so the
 * user can watch the run's progress in the editor.
 *
 * Branches the three meaningful outcomes:
 *   - started      → confirm + open the task session (trace polling lives there)
 *   - awaiting_approval (202) → tell the user a human approval is now pending + offer to review
 *   - 402 plan limit → upgrade deep-link (mirrors createProject)
 */
async function runTask(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
  task?: bfApi.BfTask,
): Promise<void> {
  if (!task) return;
  if (!(await ensureSignedIn(context))) return;

  const label = task.key ?? task.title;
  try {
    const result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: `BuilderForce: dispatching ${label}…` },
      () => bfApi.submitExecution(context.secrets, task.id),
    );

    if (result.awaitingApproval) {
      const reason = result.awaitingApproval.reason ?? "A manager approval is required before this run can start.";
      const action = await vscode.window.showWarningMessage(
        `BuilderForce: ${label} is awaiting approval. ${reason}`,
        "Review Approvals",
      );
      if (action === "Review Approvals") void vscode.commands.executeCommand("builderforce.humanRequests");
      return;
    }

    // Run started — refresh task state (status may have flipped to in_progress) and open
    // the unified Brain seeded for this task so the user can follow up / steer it.
    bfApi.invalidateTasks(getSelectedProject()?.id);
    projects.refresh();
    openWorkspace(context, {
      kind: "task",
      task: { id: task.id, key: task.key, title: task.title, projectId: getSelectedProject()?.id, dispatched: true },
    });
    vscode.window.showInformationMessage(`BuilderForce: dispatched ${label} to the platform runtime.`);
  } catch (e) {
    const message = (e as Error).message;
    const dispatchErr = e instanceof bfApi.BfDispatchError ? e : undefined;
    // A coded 402 (credits, minutes, daily guard, spend cap…) carries the server's own reason; only an
    // uncoded 402 is the generic run-limit prompt.
    if (isTokenLimitError(dispatchErr)) {
      await showTokenLimitNotice(label, dispatchErr?.serverMessage);
      return;
    }
    if (dispatchErr?.httpStatus === 402 || /HTTP 402/.test(message)) {
      await handlePlanLimit("BuilderForce: your plan's run limit is reached. Upgrade your workspace to dispatch more runs.");
      return;
    }
    if (message.includes(NOT_SIGNED_IN)) {
      const action = await vscode.window.showWarningMessage("Sign in to BuilderForce first.", "Sign In");
      if (action) void vscode.commands.executeCommand("builderforce.signIn");
      return;
    }
    vscode.window.showErrorMessage(`BuilderForce: could not dispatch ${label} (${message}).`);
  }
}

/**
 * Review the tenant's pending human-in-the-loop approvals (GET /api/approvals) and
 * resolve one (PATCH /api/approvals/:id — the same endpoints the web HumanRequestsView /
 * ApprovalResolveControl use). A quick-pick lists each pending request; selecting one
 * offers Approve/Reject (for approval kinds) or an answer box (for question/feedback),
 * then refreshes the list + the task tree (an approval may have started a run).
 */
async function reviewHumanRequests(
  context: vscode.ExtensionContext,
  projects: ProjectsTreeProvider,
  requestedApprovalId?: string,
): Promise<void> {
  if (!(await ensureSignedIn(context))) return;

  let pending: bfApi.BfApproval[];
  try {
    pending = await bfApi.listHumanRequests(context.secrets, { status: "pending" });
  } catch (e) {
    surfaceError(e, "approvals:load", `BuilderForce: could not load approvals (${(e as Error).message}).`);
    return;
  }
  if (!pending.length) {
    vscode.window.showInformationMessage("BuilderForce: no pending approvals.");
    return;
  }

  const isAnswerable = (a: bfApi.BfApproval): boolean => a.kind === "question" || a.kind === "feedback";
  const requested = requestedApprovalId
    ? pending.find((a) => String(a.id) === String(requestedApprovalId))
    : undefined;
  const pick = requested ? { approval: requested } : await vscode.window.showQuickPick(
    pending.map((a) => ({
      label: `$(${isAnswerable(a) ? "comment" : "shield"}) ${a.description?.slice(0, 70) || a.actionType || a.kind || "Approval"}`,
      description: a.kind ?? "",
      detail: a.executionId ? `execution #${a.executionId}` : a.agentHostId ? `host #${a.agentHostId}` : undefined,
      approval: a,
    })),
    { title: "BuilderForce: pending approvals", placeHolder: "Select a request to resolve" },
  );
  if (!pick) return;
  const approval = pick.approval;

  let decision: "approve" | "reject" | "answer";
  let note: string | undefined;
  if (isAnswerable(approval)) {
    const answer = await vscode.window.showInputBox({
      title: `Answer: ${approval.description?.slice(0, 80) ?? "request"}`,
      prompt: "Your answer is delivered to the run and resumes it.",
      ignoreFocusOut: true,
      validateInput: (v) => (v.trim() ? undefined : "An answer is required"),
    });
    if (answer === undefined) return;
    decision = "answer";
    note = answer.trim();
  } else {
    const choice = await vscode.window.showQuickPick(
      [
        { label: "$(check) Approve", value: "approve" as const },
        { label: "$(x) Reject", value: "reject" as const },
      ],
      { title: approval.description?.slice(0, 80) ?? "Resolve approval", placeHolder: "Approve or reject this request" },
    );
    if (!choice) return;
    decision = choice.value;
    note = await vscode.window.showInputBox({
      title: `${decision === "approve" ? "Approve" : "Reject"} — optional note`,
      prompt: "Optional review note (press Enter to skip)",
      ignoreFocusOut: true,
    });
    if (note === undefined) return; // cancelled
    note = note.trim() || undefined;
  }

  try {
    const updated = await bfApi.resolveHumanRequest(context.secrets, approval.id, decision, note);
    // An approval may have auto-started a run — refresh the board/task tree to reflect it.
    bfApi.invalidateTasks(getSelectedProject()?.id);
    projects.refresh();
    void vscode.commands.executeCommand("builderforce.refreshInbox");
    const verb = decision === "answer" ? "answered" : decision === "approve" ? "approved" : "rejected";
    const started = updated.startedExecutionId ? ` Run #${updated.startedExecutionId} started.` : "";
    vscode.window.showInformationMessage(`BuilderForce: request ${verb}.${started}`);
    // Loop back so several can be cleared in one sitting if more remain.
    const remaining = await bfApi.listHumanRequests(context.secrets, { status: "pending" });
    if (remaining.length) {
      const action = await vscode.window.showInformationMessage(
        `BuilderForce: ${remaining.length} approval(s) still pending.`,
        "Review Next",
      );
      if (action === "Review Next") void reviewHumanRequests(context, projects);
    }
  } catch (e) {
    surfaceError(e, "approvals:resolve", `BuilderForce: could not resolve approval (${(e as Error).message}).`);
  }
}

let auditExecution: AuditExecution | undefined;
/** The run host, so deactivate can await its queued sub-agent journal writes. */
let activeRunHost: BrainRunHost | undefined;

export async function deactivate(): Promise<void> {
  // No run outlives the editor: every background shell job (a dev server, a watcher) dies here.
  // …and no `/launch` loopback server: every local launcher is closed, and awaited.
  await Promise.all([auditExecution?.flushClose(), killAllJobs(), closeComposerLaunchers()]);
  // A child that settled during close has its persist queued: land it, or the parent's
  // journal record still says `running` and the resume offers a dead child (chat #61651).
  await activeRunHost?.flush?.();
  // Flush and close the knowledge SQLite handles before the host exits (the same shared shutdown the subscription starts: every caller awaits the one real close).
  await shutdownKnowledge();
}

/** Re-push every auth-gated surface after sign-in/out. Evermind and the Brain
 *  panel both gate on the tenant JWT in `init`; a missed refresh leaves them on
 *  the sign-in wall while the host already knows a key is stored. */
function refreshAuthBoundSurfaces(): void {
  refreshWorkspaceSurfaces();
  evermindView?.refresh();
  voiceMarketplaceView?.refresh();
  void vscode.commands.executeCommand("builderforce.refreshSessions");
  void vscode.commands.executeCommand("builderforce.refreshInbox");
  void vscode.commands.executeCommand("builderforce.refreshProjects");
  void insights?.start();
  void diagnostics?.refresh();
  meetings?.refresh();
}

async function signIn(context: vscode.ExtensionContext, auth: BuilderForceAuthProvider): Promise<void> {
  // A stored key the gateway refuses would make the session lookup below hand back
  // the dead session without opening the browser — "signed in", every panel empty,
  // and this button a no-op. Drop it first so the flow below really signs in.
  if ((await bfApi.probeEditorKey(context.secrets)) === "rejected") await auth.removeSession();
  try {
    await vscode.authentication.getSession(BuilderForceAuthProvider.id, ["gateway"], {
      createIfNone: true,
    });
  } catch (e) {
    const msg = (e as { message?: string }).message ?? String(e);
    // A cancelled sign-in is a decision, not a fault: it is neither shown nor filed.
    if (!/cancel/i.test(msg)) surfaceError(e, "auth:signIn", `BuilderForce: ${msg}`);
    return;
  }
  // AWAIT the context flip so `when: builderforce.signedIn` reveals Evermind
  // before we refresh it. A fire-and-forget sync made `evermindView?.refresh()`
  // a no-op (view not resolved yet); the webview then never got a post-auth init.
  await syncSignedInContext(context);
  bfApi.clearJwt();
  clearPlatformToolsCache();
  // Toast what is TRUE: a key that cannot mint a tenant token is not a working sign-in.
  const verdict = await bfApi.probeEditorKey(context.secrets);
  if (verdict === "rejected" || verdict === "none") {
    await signOut(context, auth, { quiet: true });
    void promptSignInAgain();
    return;
  }
  if (verdict === "ok") {
    vscode.window.showInformationMessage(vscode.l10n.t("BuilderForce: signed in."));
  } else {
    vscode.window.showWarningMessage(
      vscode.l10n.t("BuilderForce: signed in, but the gateway can't be reached right now. Your panels will load once it responds."),
    );
  }
  refreshAuthBoundSurfaces();
  // Land the user on a ready board instead of "Select or create a project…":
  // zero-setup onboarding provisions a Default project, so auto-select it.
  void autoSelectDefaultProject(context);
}

/** After sign-in, if no project is selected yet, select the workspace's sole/first
 *  project so the user lands on a ready board instead of the "Select or create a
 *  project…" placeholder. Zero-setup onboarding provisions a Default project on the
 *  web, so a fresh builder has exactly one to land on. Best-effort and silent on any
 *  failure — the manual "Select or create a project…" affordance always remains. */
async function autoSelectDefaultProject(context: vscode.ExtensionContext): Promise<void> {
  if (getSelectedProject()) return; // a returning user keeps their persisted selection
  try {
    const list = await bfApi.listProjects(context.secrets);
    const first = list[0];
    if (!first) return; // no projects yet — leave the create affordance
    setSelectedProject({ id: first.id, name: first.name });
    bfApi.invalidateTasks(first.id);
    void vscode.commands.executeCommand("builderforce.refreshProjects");
  } catch {
    /* best-effort — leave the manual picker affordance in place */
  }
}

async function signOut(
  context: vscode.ExtensionContext,
  auth: BuilderForceAuthProvider,
  /** `quiet`: the caller explains the sign-out itself (a refused key → "sign in again"). */
  opts: { quiet?: boolean } = {},
): Promise<void> {
  await auth.removeSession();
  await clearGatewayPick();
  await syncSignedInContext(context); // collapse back to the login-only Welcome panel
  bfApi.clearJwt();
  clearPlatformToolsCache();
  clearPersonalityBlockCache();
  bfApi.setSelectedWorkspace(undefined);
  await context.globalState.update(SELECTED_TENANT_KEY, undefined);
  setGroundingSummary(undefined);
  setSelectedProject(undefined);
  await clearLastSeenEverywhere(context.globalStorageUri.fsPath); // the next sign-in may be another account's: its graphs are not shown
  if (!opts.quiet) vscode.window.showInformationMessage("BuilderForce: signed out.");
  refreshAuthBoundSurfaces();
}

/**
 * `Change model` — the SAME rows the composer's `/` menu offers, in the same order,
 * with the same funding line, rendered as a QuickPick.
 *
 * This picker and the Brain panel's menu used to build their lists independently:
 * different grouping order, their own vendor names, their own "who pays" wording,
 * both reading the same endpoints. The rows now come from the shared
 * `buildModelItems` (brain-embedded — deliberately React-free so this Node host can
 * import it) and the copy from the shared `modelChoiceLabels`, so the two surfaces
 * can only differ in chrome. It stays because a user who never opens the Brain panel
 * (Sessions view overflow, command palette, the BuilderForce chat agent)
 * still needs a way to change models.
 */
/** Display name of each on-device runtime. Product names, so they are NOT localized —
 *  every locale writes "Ollama" and "FreeToken" the same way, and routing a brand
 *  through the message catalog would add keys no translator should ever change. */

/**
 * Picker rows for the models this MACHINE can serve.
 *
 * Their own group, above the gateway tiers, because they belong to a different funding
 * story than any of them: nothing is spent, no account is consulted, and the turn works
 * with the network down. That is also why they survive the `canChooseModel` gate and the
 * signed-out path below — a gated pin is dead because the GATEWAY would refuse it, and
 * these never reach the gateway.
 */
type ModelPickRow = vscode.QuickPickItem & {
  selection?: ChatModelSelection;
  unlock?: boolean;
};

function localModelRows(
  models: readonly LocalModel[],
  labels: ModelChoiceLabels,
): ModelPickRow[] {
  if (models.length === 0) return [];
  // Through the shared builder, not a parallel one: this fallback picker and the
  // composer's menu must name a runtime the same way, and the group heading and funding
  // sentence are already translated once in `modelChoiceLabels`.
  const items = buildModelItems(
    { local: localModelOptions(models), byo: [], free: [], plan: [], paid: [] },
    labels, undefined, { signedIn: false },
  );
  // The builder files each row by where it RUNS (`runsOnDevice`): an engine on this machine under "On this device", a hosted
  // runtime reached from here (Kimi Code) under the accounts - so a heading per group, as the main picker does.
  const rows: ModelPickRow[] = [];
  let tier: ModelCategory | undefined;
  for (const item of items) {
    if (item.category !== tier) {
      tier = item.category;
      rows.push({ label: modelCategoryLabel(tier, labels), kind: vscode.QuickPickItemKind.Separator });
    }
    rows.push({ label: `$(vm) ${item.label}`, detail: item.detail, selection: item.selection });
  }
  return rows;
}

/**
 * The local-only picker — what a user sees when the gateway cannot offer a choice (no
 * entitlement, or signed out) but this machine can. Without it those two paths dead-end
 * on a message about plans, which is the wrong answer for someone who has a runtime
 * already running locally.
 */
async function pickLocalOnly(rows: ModelPickRow[]): Promise<boolean> {
  const pick = await vscode.window.showQuickPick(rows, {
    title: vscode.l10n.t("Select BuilderForce model"),
    placeHolder: vscode.l10n.t("Models served on this machine"),
    matchOnDescription: true,
  });
  if (!pick?.selection || pick.selection.mode !== "model") return false;
  applyModelPick(pick.selection);
  return true;
}

/** Resolves true only when a model was picked (a dismissed, failed or signed-out pick is false). */
async function pickModel(context: vscode.ExtensionContext): Promise<boolean> {
  // Probed FIRST, and outside the try: the gateway lookup below throws when signed out,
  // and a local runtime must still be offerable in that state. The tenant's own models are
  // re-read first (bounded: a slow listing never holds the picker), so one published since is offered.
  await refreshTenantModelsForPicker(tenantModels);
  const localModels = await listLocalModels(getLocalModelsConfig());
  const localRows = localModelRows(localModels, modelChoiceLabels());
  try {
    const { models, freeModels, configuredModels, canUsePremiumModels, premiumModels, canChooseModel, byo, premiumInfo, identity } =
      await getModels(context.secrets, true);

    // When premium is locked, the gateway tells us WHY and which step opens it.
    // Same unlock vocabulary the chat error banner uses, so the picker and a failed
    // turn name the same remedy.
    const premiumUnlock = canUsePremiumModels
      ? null
      : premiumInfo?.unlock === "validate_card"
        ? {
            label: vscode.l10n.t("$(credit-card) Add a card to unlock premium models"),
            detail: vscode.l10n.t("Your plan allows premium; it needs a validated card on file"),
          }
        : premiumInfo?.unlock === "upgrade"
          ? {
              label: vscode.l10n.t("$(rocket) Upgrade to unlock premium models"),
              detail: vscode.l10n.t("Any paid OpenRouter model, at cost + 1¢/request"),
            }
          : null;

    // Model choice is a gated entitlement (frontier access: paid plan, superadmin,
    // premium override, or a connected BYO account). Without it the gateway rejects a
    // pinned model, so offering one would be a dead control — clear the pin instead.
    if (!canChooseModel) {
      // The entitlement being absent says the GATEWAY will refuse a pin. It says nothing
      // about a runtime on this machine, so offer those before falling back to the
      // upgrade path — otherwise a developer with Ollama running is told to buy a plan to
      // use hardware they already own.
      if (localRows.length > 0 && (await pickLocalOnly(localRows))) return true;
      // A clear, not a person's pick: the mode they chose stays (Specific then says
      // `no_specific_model` rather than quietly running Auto).
      setSelectedModel(undefined);
      const action = await vscode.window.showInformationMessage(
        vscode.l10n.t(
          "Model choice needs a paid plan or a connected provider account. Connect your own Anthropic/OpenAI key to pick models and have turns billed to your account.",
        ),
        vscode.l10n.t("Open settings"),
      );
      if (action) void vscode.commands.executeCommand("builderforce.openSettings");
      return false;
    }

    const labels = modelChoiceLabels();
    const items = buildModelItems(
      {
        configured: configuredModels.map((model) => ({ id: model.ref, label: model.name })),
        local: localModelOptions(localModels),
        byo: byo.models.map((model) => ({ id: model.id, vendor: model.vendor })),
        free: freeModels,
        plan: models,
        paid: canUsePremiumModels ? premiumModels : [],
      },
      labels,
      identity, { signedIn: true },
    );

    // One separator per funding tier, in the builder's cost order. `auto` and the BYO
    // pool are routes rather than models, so they carry a glyph instead of a heading.
    const GLYPH: Partial<Record<string, string>> = { auto: "$(sparkle) ", byo_pool: "$(layers) " };
    const rows: ModelPickRow[] = [];
    let tier: ModelCategory | undefined;
    for (const item of items) {
      if (item.category !== tier) {
        tier = item.category;
        if (tier !== "auto") rows.push({ label: modelCategoryLabel(tier, labels), kind: vscode.QuickPickItemKind.Separator });
      }
      rows.push({
        label: `${GLYPH[item.key] ?? ""}${item.label}`,
        description: modelCategoryLabel(item.category, labels),
        detail: item.detail,
        selection: item.selection,
      });
    }

    // Premium is off — SAY SO, and name the step that turns it on. Silently omitting
    // the group made the picker look like it was missing models the web app plainly
    // offers. Picking this row opens the page that unlocks it rather than pinning
    // anything.
    if (premiumUnlock) {
      rows.push(
        { label: labels.categoryPaid, kind: vscode.QuickPickItemKind.Separator },
        { label: premiumUnlock.label, detail: premiumUnlock.detail, unlock: true },
      );
    }

    rows.push(...localRows);

    // Kimi Code is installed and NOT usable — say so, for the same reason the premium row
    // above exists. Someone looking at Kimi Code running in the next sidebar over, and at
    // a BuilderForce picker that offers none of it, is owed the reason and the remedy.
    // Selecting the row pins nothing (`selection` is undefined, which the handler below
    // already treats as "no change"); it is there to be READ.
    const kimiIssue = getKimiCodeUnavailableReason();
    if (kimiIssue) {
      rows.push(
        { label: "Kimi Code", kind: vscode.QuickPickItemKind.Separator },
        {
          label: vscode.l10n.t("$(warning) Kimi Code is installed but signed out"),
          detail: kimiIssue.reason === "expired"
            ? vscode.l10n.t("Its login has expired — sign in again in Kimi Code and the model appears here.")
            : kimiIssue.reason === "no_endpoint"
              ? vscode.l10n.t("Its config declares no API endpoint. Re-run Kimi Code once to rewrite it.")
              // The shape-mismatch case is the one where OUR reader is the suspect, so it
              // shows what it actually found (field names only, never a credential).
              : vscode.l10n.t("Sign in inside Kimi Code and it appears here. {0}", kimiIssue.detail),
        },
      );
    }

    const pick = await vscode.window.showQuickPick(rows, {
      title: vscode.l10n.t("Select BuilderForce model"),
      placeHolder: byo.providers.length > 0
        ? vscode.l10n.t("Your own connected accounts are billed to your key — no plan credit used")
        : vscode.l10n.t("Pick a model for new turns"),
      matchOnDescription: true,
      matchOnDetail: true,
    });
    if (pick === undefined) return false;
    if (pick.unlock) {
      void vscode.env.openExternal(
        vscode.Uri.parse(
          `${getWebBaseUrl()}${premiumInfo?.unlock === "upgrade" ? "/pricing?upgrade=pro" : "/pricing"}`,
        ),
      );
      return false;
    }
    if (!pick.selection) return false;
    applyModelPick(pick.selection);
    return true;
  } catch (e) {
    const message = (e as { message?: string }).message ?? String(e);
    if (message.includes(NOT_SIGNED_IN)) {
      // Signed out is not a dead end when this machine can serve the turn itself.
      if (localRows.length > 0 && (await pickLocalOnly(localRows))) return true;
      const action = await vscode.window.showWarningMessage(vscode.l10n.t("Sign in to BuilderForce first."), vscode.l10n.t("Sign In"));
      if (action) void vscode.commands.executeCommand("builderforce.signIn");
    } else {
      vscode.window.showErrorMessage(`BuilderForce: ${message}`);
    }
    return false;
  }
}

/**
 * Run the codebase scan if a folder is open (PRD 41 A4: the deterministic part never needs a key; see `workspaceScanRun.ts`). Only ever
 * called on the person's request (`builderforce.rescanCodebase`): nothing scans or walks the workspace on its own.
 */
async function scanWorkspaceOnRequest(context: vscode.ExtensionContext): Promise<void> {
  await runWorkspaceScan({
    root: () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
    registerWorkspace: (root) => void registerWorkspace(root),
    refreshSymbolIndex: (root) => workspaceSymbolIndex(root).refresh(),
    policyResolved: platformPolicyResolved,
    key: async () => context.secrets.get(SECRET_KEY),
    resolveRoute: () => resolveModelRoute(context.secrets),
    noModelReason: (route) => (routeNeedsLocalModel(route) ? "no_local_model" : routeNeedsSpecificModel(route) ? "no_specific_model" : null),
    routeRequiresSignIn,
    promptNoModel: (reason) => void showNoLocalModelPrompt(reason),
    scopes: builderforceScopes,
    upgradeScope: (scope) => upgradeBuilderforceScope(scope.root),
    scan: (root, route, f) => scanCodebase(context.secrets, root, route, f),
    setGrounding: setGroundingSummary,
    syncAllowed: () => currentCapabilities().sync,
    afterScan: afterWorkspaceScan.bind(undefined, context.secrets),
    withProgress: (title, work) => Promise.resolve(vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, work)),
    info: (message) => void vscode.window.showInformationMessage(message),
    error: (message, e) => console.error(message, e),
  }, true);
}
