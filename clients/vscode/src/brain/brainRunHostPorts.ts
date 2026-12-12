/**
 * The editor-bound ports behind the host-owned Brain run — the ONLY place the run
 * host meets `vscode`. Everything here is the same primitive the native chat
 * participant already uses (tool catalog, model route, Brain persistence, Evermind
 * hooks, session notes), assembled once so the webview's run and the participant's
 * run are the same run on a different surface.
 */

import * as vscode from "vscode";
import { getGlobalRunState, getRunSnapshot, isRunning, type BrainPersistenceAdapter, type BrainStreamFn, type LocalChatIdentity, type ModelFallbackEvent, utilityUsageObserver } from "@seanhogg/builderforce-brain-embedded";
import { postRunOutcome } from "../gateway/gateway";
import { activeEntityScope } from "../auth/chatAccount";
import { activeWorkspaceManager, fetchRunContextSection, getCurrentUserId, projectEvermindHooks } from "../bfApi";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { readLocalDeviceId } from "../localFirst/localDeviceId";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { editorRunSettings } from "../run/editorRunSettings";
import { deviceLedgerPorts } from "../run/runUsageLedgerPorts";
import { auditToolCatalog } from "../audit/auditToolCatalog";
import { brainToolCatalog } from "./brainToolCatalog";
import { agentFlowToolOptions, directivesWithAgentFlow } from "../agents/agentFlowRunPorts";
import type { LocalAgentRuns } from "../agents/localAgentWebviewRun";
import { localWindowModels, localWindowProbes, onDeviceTasks, onDeviceTasksObserving, resolveRunModelChoice, streamReviewModel } from "../models/modelRouting";
import type { EffectiveModelChoice } from "../models/modelState";
import { refreshPendingChanges } from "../git/gitChanges";
import { editorRunSetupPorts } from "../run/runSetupPorts";
import { chatTouchedPathsReader } from "../run/runChatTouchedPaths";
import { recordEditorRunEnd } from "../run/editorRunEnd";
import { claimProjectRunLearning } from "../localFirst/projectDataSnapshots";
import { boundServerIds } from "../sessions/sessionChats";
import { recentActivitySection, RUN_GROUNDING_BUDGET_MS, stableGroundingWithin } from "../memory/grounding";
import { setLocalChatRuns } from "../diagnostics/attention";
import { createInterruptedRuns } from "../panels/interruptedRunsView";
import { createChildLedger } from "../child/childLedger";
import { persistChildrenTo } from "../child/childRunJournal";
import { startedCommandsOf } from "../child/childRunSpawner";
import { askedText } from "../run/runAsked";
import { runPlanTexts } from "../runDelta/runPlanTexts";
import { editorChatSessionKey } from "../memory/sessionNotes";
import { createBrainRunHost, type BrainRunHost } from "./brainRunHost";
import { editorShipPorts } from "../verify/editorShipPorts";
import { gateStarts } from "../run/hostStartGate";
import { changeSetIdentityForHostRun, recordChangeSetAroundRun } from "../run/runChangeSets";
import { editorRunDelta } from "../runDelta/editorRunDelta";
import { installRunOutcomes } from "../runOutcomes/installRunOutcomes";
import { authorizeRelease } from "../runDelta/releaseAuthority";
import { RELEASE_JOURNAL_WAIT_MS, releaseHeldRun } from "../runDelta/releaseHeldRun";
import { installRunRecovery } from "../run/installRunRecovery";
import { createHostRunLifecycle } from "../run/hostRunLifecycle";
import { installLocalDomainTools, type DomainToolRequest } from "../tools/installLocalDomainTools";
import { routeToLocalDomainTools } from "../tools/localDomainToolRouting";
import { ticketServerIdLookup } from "../tickets/localTicketIdBridge";
import { localChatTicketScope } from "../tickets/localTicketScope";
import { platformCapabilityAllows } from "../platform/platformPolicy";
import { liveChatIdentity, type PlatformChatIdentity } from "../platform/platformTools";
import type { ToolDef } from "../tools/fileTools";
import { changeTouches, type LocalFirstStore } from "@builderforce/local-first";
import type { LocalModelsConfig } from "../models/localModels";
import { resolveRunPolicyGates } from "../platform/policyGates";
import { editorRunDirectives } from "../hooks/editorDirectives";
import { codeHealthStopFor } from "../runDelta/codeHealthStopFor";
import { groundingStopFor } from "../runDelta/groundingStopFor";
import { editorSessionDelta } from "../runDelta/editorSessionDelta";
import { withWorkspaceStaleness } from "../memory/memoryStaleness";
import { evermindWithinBudget } from "../memory/evermindBudget";
import { routeStreamForRun } from "./runStream";
import type { HostFailoverPolicy } from "./brainRunHostContract";
import { lastKnownFailoverSettings, readFailoverSettings } from "../bfApi/failoverPreferences";

/** The Sessions-tree overlay source for host-owned runs (one bucket, not per panel). */
const RUNS_SOURCE = "brain-host";

export interface VsCodeRunHostHooks {
  /** A chat gained a turn — refresh the Sessions sidebar. */
  onChatsChanged(): void;
  /** A platform (catalog) write happened — refresh Project & Tasks. */
  onPlatformWrite(toolName: string): void;
  /**
   * The local-model settings (PreFetch tier 3), supplied by the composition root
   * (`extension.ts` passes `gateway.getLocalModelsConfig`) so this module's import graph
   * never reaches `gateway` for them. Absent, tier 3 is skipped.
   */
  localModels?: () => LocalModelsConfig;
  /**
   * The ONE `LocalAgentRuns` the composition root builds (its live and steer state must not be split), read lazily: it is built
   * after this host. A sub-agent that named an installed local agent runs on it.
   */
  localAgentRuns?: () => LocalAgentRuns | undefined;
}

function workspaceRoot(): string {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? "";
}

/**
 * Bind the adapter to this host's store. Idempotent, and LAZY on purpose:
 * `localBrainApplication` mints the device id and only then persists it, so at
 * host-construction time a fresh install has none yet and an eager bind would
 * throw `local_device_id_required` and take the whole extension host down.
 * By the time a tool request is dispatched the id is durable.
 */
function installHostDomainTools(ctx: vscode.ExtensionContext, store: LocalFirstStore): void {
  const deviceId = readLocalDeviceId(ctx.globalState);
  if (deviceId.length === 0) return;
  installLocalDomainTools(ctx, { localFirstStore: store, localDeviceId: deviceId, scope: activeEntityScope });
}

/**
 * The ONE call on the tool-dispatch path. It writes the local repository and queues
 * the store's sync event; it never reaches bfApi.
 */
function runInstalledDomainTool(ctx: vscode.ExtensionContext, request: DomainToolRequest) {
  return installLocalDomainTools(ctx).execute(request);
}

/**
 * Project and ticket tools are the installed adapter ALWAYS — signed in or not, sync
 * granted or not (`localDomainToolRouting.ts` says why): the write lands on this
 * device and the batched sync carries it to the account. `chat` is the run's chat: its
 * client id is stamped onto a created ticket, and it scopes the ticket reads (this
 * device's unsynced tickets included) and status changes (its own tickets only).
 */
function routeDomainToolsLocal(
  ctx: vscode.ExtensionContext,
  store: LocalFirstStore,
  identity: LocalChatIdentity,
  messages: Pick<BrainPersistenceAdapter, "getMessages">,
  tools: readonly ToolDef[],
  chat?: PlatformChatIdentity,
): readonly ToolDef[] {
  installHostDomainTools(ctx, store);
  return routeToLocalDomainTools(
    tools,
    (request) => runInstalledDomainTool(ctx, request),
    chat?.clientChatId,
    // Ids resolve in the active account only (a SyncId is per tenant), read at call time.
    ticketServerIdLookup(store, activeEntityScope),
    localChatTicketScope(store, identity, chat, activeEntityScope),
    {
      // Read at call time: the mode (and with it sync) can change while the run is going.
      syncOn: () => platformCapabilityAllows("synchronize"),
      latestUserText: () => latestUserText(messages, chat?.localChatId),
    },
  );
}

/** The newest rows read for the person's latest message; the whole transcript only when a long run buried it. */
const LATEST_USER_TAIL = 40;

const lastUserRow = (rows: readonly { role: string; content: string }[]): string | undefined => {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i]!;
    if (row.role === "user") return row.content;
  }
  return undefined;
};

/**
 * The person's latest message in the run's chat — read at call time, so a steer counts. Asked
 * only when the chat guard would refuse a write, and from the transcript's tail.
 */
async function latestUserText(messages: Pick<BrainPersistenceAdapter, "getMessages">, localChatId: unknown): Promise<string | undefined> {
  const chatId = Number(localChatId);
  if (!Number.isInteger(chatId)) return undefined;
  const tail = await messages.getMessages(chatId, LATEST_USER_TAIL);
  const found = lastUserRow(tail);
  if (found !== undefined || tail.length < LATEST_USER_TAIL) return found;
  return lastUserRow(await messages.getMessages(chatId));
}

export function createVsCodeRunHost(ctx: vscode.ExtensionContext, hooks: VsCodeRunHostHooks): BrainRunHost {
  const { secrets } = ctx;
  const local = localBrainApplication(ctx);
  // Runs are keyed by LOCAL chat id; the tree lists SERVER chats, so each report carries
  // the bound server ids (latest report wins — the lookups are async). The run store
  // fires on every streamed token, and each id lookup reads the local store, so only a
  // change of the run set looks them up — or, forced, a commit that may have bound a
  // live chat (a bind, a sync receipt) while the set stayed the same.
  let runsReport = 0;
  let runsKey: string | undefined;
  const sortedIds = (ids: readonly number[]): string => [...ids].sort((a, b) => a - b).join(",");
  const reportRuns = (state: { running: number[]; awaiting: number[] }, force = false): void => {
    // Sorted: the run store lists cells in LRU order, which moves without the set changing.
    const key = `${sortedIds(state.running)}|${sortedIds(state.awaiting)}`;
    if (!force && key === runsKey) return;
    runsKey = key;
    const report = ++runsReport;
    void boundServerIds(local.identity, [...state.running, ...state.awaiting]).then((serverIds) => {
      if (report === runsReport) setLocalChatRuns(RUNS_SOURCE, state, serverIds);
    });
  };
  // installHostDomainTools is intentionally deferred to the tool-dispatch path
  // (lazy on purpose: localBrainApplication mints the device id only after
  // globalState persists it, so an eager bind at construction would throw
  // local_device_id_required and crash the extension host on first activation).
  const streamForRoute = (onFallback?: (event: ModelFallbackEvent) => void, choice?: EffectiveModelChoice, failoverPolicy?: HostFailoverPolicy): Promise<BrainStreamFn> =>
    routeStreamForRun(secrets, onFallback, choice, failoverPolicy);
  /** Each chat's latest run's file-tool writes (paths as its tools named them), for the run delta. */
  const runWrites = new Map<number, string[]>();
  const host = createBrainRunHost({
    tools: async (projectId, children, signal, opts) => {
      // The run's chat names its CURRENT server chat at call time: a sync receipt can rebind it mid-run.
      const chatIdentity = opts.chatIdentity ? liveChatIdentity(opts.chatIdentity, local.identity) : undefined;
      const withChat = { ...opts, ...(chatIdentity ? { chatIdentity } : {}) };
      const tools = await brainToolCatalog(secrets, workspaceRoot() || undefined, projectId, children, signal, {
        ...withChat,
        ...agentFlowToolOptions(ctx),
      });
      const catalog = opts.audit && projectId != null ? auditToolCatalog(secrets, tools, projectId, opts.audit) : tools;
      return routeDomainToolsLocal(ctx, local.store, local.identity, local.persistence, catalog, chatIdentity);
    },
    workspaceRoot,
    // A sub-agent, a resumed child and an idle owner's wake open through the SAME gated start as a panel turn (below).
    startThrough: (spec) => gated.start(spec),
    startLocalAgent: (spec) => hooks.localAgentRuns?.()?.start(spec) ?? Promise.resolve(vscode.l10n.t("Local agents are not ready yet.")),
    stream: streamForRoute,
    modelChoice: (personaModel) => resolveRunModelChoice(secrets, personaModel),
    failoverSettings: () => readFailoverSettings(secrets),
    lastFailoverSettings: lastKnownFailoverSettings,
    localProbes: localWindowProbes,
    localModels: localWindowModels,
    onDeviceTasks,
    // Each served task call is a `utility` row in the run's chat (the same ledger as its model calls).
    onDeviceTasksFor: (run) => onDeviceTasksObserving(utilityUsageObserver(local.usage, run, (error) => hostLog(`[usage ledger] utility write failed: ${String(error)}`))),
    persistence: {
      sendMessages: (chatId, messages) => local.persistence.sendMessages(chatId, messages),
    },
    // PRD 36: the panel's chats are LOCAL — their ids never leave the machine. A run binds
    // its chat on sign-in (title + project only) and names the bound server chat, or none.
    chatIdentity: async (chatId) => {
      const [serverChatId, clientChatId] = await Promise.all([
        local.identity.bind(chatId).catch((error: unknown) => {
          hostLog(`[chat identity] bind failed for local chat ${chatId}: ${String(error)}`);
          return undefined;
        }),
        local.identity.clientIdFor(chatId),
      ]);
      return { serverChatId: serverChatId ?? null, ...(clientChatId ? { clientChatId } : {}) };
    },
    // Stage models, pipeline routing and the USD cap — read per run (`editorRunSettings.ts`).
    runSettings: (projectId) => editorRunSettings(secrets, projectId),
    // The chat's usage ledger on this device: every call, the outcome, an avoided call.
    ...deviceLedgerPorts(local.usage, hostLog),
    // Every sub-agent journaled WITH its parent run, so a run the editor dies inside resumes knowing its children.
    childLedger: createChildLedger({ startedCommands: startedCommandsOf, persist: persistChildrenTo(local.store), log: hostLog }),
    // PRD 45 ship-gate ports — verifier + git once per workspace root, the reviewer per run.
    shipPorts: editorShipPorts,
    reviewStream: (opts, handlers) => streamReviewModel(secrets, opts, handlers),
    // How a code-changing run's coder did — so the next run's coder is picked on evidence.
    reportOutcome: (outcome) => postRunOutcome(outcome),
    reportRunRecord: (record) => postRunOutcome(record),
    evermind: (projectId, serverChatId) => evermindWithinBudget(withWorkspaceStaleness(projectEvermindHooks(secrets, projectId, serverChatId), workspaceRoot() || undefined)),
    // The ONE api `ContextSource` the native participant and the cloud engine read.
    // Continuity-scoped to the conversation's server chat — an unbound chat has no
    // history there to measure a delta against.
    runContext: (projectId, serverChatId, query) =>
      fetchRunContextSection(secrets, projectId, { ...(serverChatId != null ? { scope: `chat:${serverChatId}` } : {}), query }),
    // The tenant's effective governance gates — the one resolver both editor
    // surfaces share, so a gate holds in the panel exactly as in the participant.
    policyGates: (projectId) => resolveRunPolicyGates(secrets, projectId),
    // The workspace's committed `.builderforce/` rules + hooks — the same assembly the
    // native participant uses.
    directives: (scope, chatMode) => directivesWithAgentFlow(ctx, editorRunDirectives(ctx.workspaceState, workspaceRoot(), scope), scope, chatMode),
    codeHealthStop: (root, runId) => codeHealthStopFor(root, runId, editorSessionDelta(secrets)),
    groundingStop: (root) => groundingStopFor(root),
    labels: {
      blockedByPolicy: (reason: string) => vscode.l10n.t("Blocked by a governance gate: {0}", reason),
    },
    onChatsChanged: () => hooks.onChatsChanged(),
    onToolRun: ({ name, mutating, remote, ok }) => {
      if (!ok || !mutating) return;
      if (remote) {
        hooks.onPlatformWrite(name);
        return;
      }
      // The tools write through `node:fs`, which raises no text-document event, so
      // nothing else would tell the Changes view that the working tree just moved. The
      // file is NOT opened in the editor — edits land on disk and stay out of the way.
      refreshPendingChanges();
    },
    onRunsChanged: (state) => reportRuns(state),
    // The note, then (Memory on) the code map + learned facts — the one run-end step the
    // native chat participant shares.
    sessionNote: (chatId, run, opts) => {
      // The run's own write evidence for its delta's attribution (`runDelta/attribution.ts`).
      const { created, edited, deleted } = run.activity;
      runWrites.set(chatId, [...(created ?? []), ...(edited ?? []), ...(deleted ?? [])]);
      return recordEditorRunEnd(secrets, workspaceRoot(), editorChatSessionKey(chatId), run, opts, {
        ledger: local.usage,
        chatId,
        runKey: chatId,
        identity: local.identity,
        claimLearning: (runId, policy) => claimProjectRunLearning(local.store, local.deviceId, runId, policy),
      });
    },
    // Fresh per run: the notes of the run that just finished, not the panel's copy.
    recentActivity: (chatId) => recentActivitySection(workspaceRoot() || undefined, chatId != null ? editorChatSessionKey(chatId) : undefined),
    // Bounded like the panel's init: a run never waits on a cold definition index's
    // whole-workspace parse; the runs after it lands get the memoised index. Late, it
    // hands back nothing, so the prompt keeps the (possibly fuller) map it already has.
    grounding: () => stableGroundingWithin(workspaceRoot() || undefined, RUN_GROUNDING_BUDGET_MS, { late: "nothing" }),
    // PRD 35 E2 / E3 / E7: default checkout, context pack, BYO preflight; and a settled
    // run's background jobs die with it.
    ...editorRunSetupPorts(secrets, workspaceRoot, ctx.globalState, hooks.localModels, undefined, chatTouchedPathsReader({
      store: local.store,
      clientIdFor: (chatId) => local.identity.clientIdFor(chatId),
      scope: activeEntityScope,
      log: hostLog,
    })),
  });
  // G22: the run journal. Start, step checkpoints and the TERMINAL status come from the
  // host's own run events (a sink on the host), so a finished run is never rewritten to
  // `interrupted` by the next activation. What the previous host left in flight is
  // surfaced in the log once recovery has run.
  const recovery = installRunRecovery(ctx, { onError: (error) => hostLog(`[run journal] start failed: ${String(error)}`) });
  void recovery.recovered.then((runs) => {
    for (const run of runs) {
      hostLog(`[run journal] interrupted by the previous editor session: ${run.runId}${run.record.payload.chatId ? ` (chat ${run.record.payload.chatId})` : ""}`);
    }
  });
  // The run list's "Interrupted" rows: host state, re-sent to every panel that attaches.
  const interrupted = createInterruptedRuns({ recovery, log: hostLog });
  // PRD 41: each finalized change set gets its run delta, computed after the run settled and posted to the chat.
  const deviceId = (): string => readLocalDeviceId(ctx.globalState);
  const delta = editorRunDelta({
    secrets,
    store: local.store,
    deviceId,
    workspaceFolders: () => (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
  });
  // PRD 41 §D1: per-run commit attribution and the git-history outcome labels (`runOutcomes/`).
  const outcomes = installRunOutcomes({ store: local.store, deviceId, log: hostLog });
  const lifecycle = createHostRunLifecycle({
    recovery,
    snapshot: (chatId) => getRunSnapshot(chatId),
    log: hostLog,
    // §12.5: an autonomous run's terminal status waits for its delta; blocking codes hold it (`runDelta/runHoldGate.ts`).
    beforeTerminal: delta.hold.beforeTerminal,
    // The terminal write (or hold) landed: a release of the just-held run, and the start that reports on it, wait for it.
    onTerminal: delta.hold.journaled,
  });
  const detachLifecycle = host.attach(lifecycle.sink);
  // A commit while chats run may have bound one of them (the run's own bind, a sync
  // receipt, an adopt): re-read the bound ids. Commits are per message or model call, so
  // only one that touched a mapping or a chat row (or whose change is unknown) is worth the read.
  const offBindings = local.store.subscribe((change) => {
    if (change && !change.syncState && !changeTouches(change, "chat")) return;
    if (runsKey !== undefined && runsKey !== "|") reportRuns(getGlobalRunState(), true);
  });
  // Baseline before the turn, immutable change set after it. A duplicate start while
  // the chat is already running is a no-op in the host — don't finalize that, or the
  // live run's edits would be claimed twice, and don't journal a start that will never
  // finish. No upload, no apply to another checkout.
  // Every run opens through this wrapper, a sub-agent included (`startThrough`). A Stop during the
  // baseline capture is held until the host has claimed the chat (`hostStartGate.ts`).
  const gated = gateStarts(host, async (payload, start) => {
    const { runId, author } = changeSetIdentityForHostRun(payload, () => crypto.randomUUID());
    // §12.5: an audit, or a turn started with Auto on (no human approves its writes), is autonomous; only a human-driven
    // turn with approvals is interactive. A sub-agent is autonomous when its owner ran with Auto on, as its start carries that.
    const mode = payload.audit || payload.autoApprove ? "autonomous" : "interactive";
    const asked = askedText(payload.userTurn);
    if (!isRunning(payload.chatId)) {
      lifecycle.started(payload.chatId, runId, asked);
      if (mode === "autonomous") delta.hold.expect(runId);
      runWrites.delete(payload.chatId); // this turn's evidence only
    }
    const recorded = recordChangeSetAroundRun(
      {
        store: local.store,
        deviceId,
        runId,
        author,
        stillRunning: () => isRunning(payload.chatId),
        onError: (error) => hostLog(`[change set] ${messageOf(error)}`),
        capture: await delta.capture(runId, payload.chatMode),
        onFinalized: delta.onFinalized({
          chatId: payload.chatId,
          mode,
          ...(payload.chatMode ? { chatMode: payload.chatMode } : {}),
          writes: () => runWrites.get(payload.chatId),
          // PRD 41 §C8.3: the task and the chat's linked tickets, local-first — their named paths are the run's plan.
          plan: async () => runPlanTexts(local.store, asked, (await local.identity.clientIdFor(payload.chatId)) ?? undefined),
          ...(workspaceRoot() ? { workspaceRoot: workspaceRoot() } : {}),
          // PRD 41 §C14: the delta syncs with the chat's project, so the web lists it under that project.
          ...(typeof payload.projectId === "number" ? { projectId: payload.projectId } : {}),
        }),
      },
      () => start(runId),
    );
    if (mode !== "autonomous") return void (await recorded);
    try {
      await recorded;
    } catch (error) {
      delta.hold.forget(runId); // nobody will read this run's verdict
      throw error;
    }
    // An autonomous start resolves after the gate's verdict AND its journaling: whoever awaits it (an audit) reads the
    // execution's hold and never reports a held run complete.
    await delta.hold.verdict(runId);
    await delta.hold.whenJournaled(runId, RELEASE_JOURNAL_WAIT_MS * 2);
  });
  return {
    ...host,
    attach: (sink) => {
      const offRuns = host.attach(sink);
      const offInterrupted = interrupted.attach(sink);
      const offDeltas = delta.attach(sink);
      return () => { offRuns(); offInterrupted(); offDeltas(); };
    },
    acknowledgeInterrupted: interrupted.acknowledge,
    runDeltas: delta.runDeltas,
    predictionShown: delta.predictionShown,
    openRunDeltaFile: delta.openFile,
    runDeltaHistory: delta.history,
    // §12.5: a person's audited release of a run held at its finalize gate (`runDelta/releaseHeldRun.ts`).
    releaseHeldRun: async (runId) => {
      await releaseHeldRun({
        recovery, store: local.store,
        journaled: (id) => delta.hold.whenJournaled(id, RELEASE_JOURNAL_WAIT_MS),
        // A signed-in person; on a board, with its approver authority (`runDelta/releaseAuthority.ts`).
        releaser: (id) => authorizeRelease({
          store: local.store,
          currentUserId: () => getCurrentUserId(secrets),
          isApprover: () => activeWorkspaceManager(secrets),
          chatClientId: async (chatId) => (await local.identity.clientIdFor(chatId)) ?? undefined,
        }, id),
        repost: delta.repost, log: (what, error) => hostLog(`[run delta] ${what}: ${String(error)}`),
      }, runId);
    },
    ...gated,
    dispose() {
      offBindings();
      outcomes.dispose();
      delta.dispose();
      detachLifecycle();
      host.dispose();
    },
  };
}
