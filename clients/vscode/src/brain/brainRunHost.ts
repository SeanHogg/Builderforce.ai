/**
 * HOST-OWNED Brain runs for the webview panel.
 *
 * The chat's agent loop used to execute inside the webview's JavaScript. That process
 * is disposable: closing the tab destroys it, and with it any run in flight — a user
 * who closed the chat to look at a file lost the run that was editing it. The loop
 * now executes HERE, in the extension host, which lives as long as the editor does.
 * The panel is a VIEW of that run: it starts one, watches it, and can be closed and
 * reopened while the run carries on.
 *
 * This module owns no `vscode` runtime import (types only, through the ports), for
 * the same reason `participantRun.ts` does not: everything between "the webview asked
 * for a run" and "the webview was told what happened" is deterministic once the
 * gateway is scripted, and is tested that way in `brainRunHost.test.ts`.
 *
 * Contract with the webview (see `webview/src/run/hostRunDriver.ts`):
 *   - `run.start` carries a {@link WebviewRunStart} — the SERIALIZABLE half of a
 *     `BrainRunRequest`. The functions (stream, tools, persistence, memory) are the
 *     host's own, assembled from the same primitives the native chat participant uses.
 *   - Every change of the run store is relayed as `run.sync` (snapshot + a trace
 *     DELTA), so the webview's store mirrors this one via `applyRemoteRun`.
 *   - `run.settled` / `run.failed` close the webview's awaited start.
 *   - `run.tool` announces a finished tool call, so the panel can refresh what a
 *     platform write changed.
 */

import {
  clearRunError,
  getGlobalRunState,
  getRunSnapshot,
  isRunning,
  resolveRunConfirm,
  runWorkflowSink,
  workflowMetricRow,
  savedChatOf,
  startRun,
  stopBeforeStart,
  subscribeRun,
  subscribeRunStore,
  type BrainRunOutcome,
} from "@seanhogg/builderforce-brain-embedded";
import { newBrainRunRef } from "@builderforce/agent-run";
import { runOpeningFields } from "./runOpeningFields";
import { bindHostRunTools } from "./hostRunTools";
import { createAutoApproveState } from "../agents/autoApproveState";
import { createHostAutoApprove } from "./hostAutoApprove";
import { chatLedgerRequest } from "../run/runUsageLedgerPorts";
import { recordingOnly } from "@builderforce/agent-tools";
import { createChildRuns } from "../child/childRuns";
import { createRunRelay } from "../run/runRelay";
import { createLlmFailureLogger } from "../models/llmFailureLog";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { childControls, ownerFinishHold } from "../child/childRunSpawner";
import { createChildRunHost, ownerOfRun, type RunSpec } from "../child/childRunHost";
import { createChildApprovalRelay } from "../child/childApprovalRelay";
import { createRunWatches } from "../run/runWatches";
import { appendedIdsOf } from "../run/hostRunLifecycle";
import { OWNER_NAME, type BrainRunHost, type BrainRunHostPorts } from "./brainRunHostContract";
import { runContextFields, startRunRepo } from "../run/runSetup";
import { runRequestFields } from "../models/stageModels";
import { createRunSteer } from "../run/runSteer";
import { composeStopHooks } from "@builderforce/run-delta";
import { createTurnQueue } from "../run/runTurnQueue";
import { anchoredAsk, askedText } from "../run/runAsked";
import { setupRunModel } from "./runModelSetup";
import { bindIdentityWithin, CHAT_IDENTITY_TIMEOUT_MS } from "./runIdentity";
import { createRunNotes } from "./runNotes";
import { specRequestFields } from "./runSpecFields";
import { hostWorkflow } from "../run/hostWorkflow";
import { KERNEL_EXECUTOR } from "../run/runExecutor";
import { createStopLatency } from "../run/stopLatency";

export { syncMessageFor } from "./brainRunHostProtocol";
export type { RunHostMessage, RunSink, RunSyncMessage, RunToolMessage, SinkEntry, WebviewRunStart } from "./brainRunHostProtocol";
export { OWNER_NAME } from "./brainRunHostContract";
export type { BrainRunHost, BrainRunHostPorts, RunContextPack, RunNoteOptions, ToolRunInfo } from "./brainRunHostContract";

export { CHAT_IDENTITY_TIMEOUT_MS } from "./runIdentity";

export function createBrainRunHost(ports: BrainRunHostPorts): BrainRunHost {
  /** Each panel's pending confirm carries why it still asks in Auto, so the note shows only on a card that is one (`hostAutoApprove.ts`). */
  const relay = createRunRelay((key, pending) => hostAuto.autoPauseOf(key, pending));
  /** A failed model call (`llm.complete` error step) is one line in the output channel - the webview's banner cannot carry the request detail. */
  const logLlmFailures = createLlmFailureLogger(hostLog);
  const { notesFor, flushNote } = createRunNotes(ports);
  /** The person's Auto switch per chat tree: the run's gate, its sub-agents and the next turn all read it LIVE. */
  const auto = ports.autoApprove ?? createAutoApproveState();
  /** The spec each run key was last started with — what a child derives from and what an
   *  idle owner is woken with. */
  const specs = new Map<number, RunSpec>();
  /** Every live sub-agent, by the chat it lives in. */
  const registry = createChildRuns();
  const approvals = createChildApprovalRelay({
    registry,
    pendingOf: (key) => getRunSnapshot(key).pendingConfirm,
    resolve: resolveRunConfirm,
  });
  const hostAuto = createHostAutoApprove({
    auto,
    specs,
    registry,
    approvals,
    reason: () => ports.labels.pausedEvenInAuto,
    pendingOf: (key) => getRunSnapshot(key).pendingConfirm,
    resolve: resolveRunConfirm,
    sync: (key) => relay.sync(key),
  });

  const { broadcast } = relay;
  /**
   * Keys whose HOST setup (gates, directives, grounding, identity, catalog, model) is in flight. Their cell changes then are
   * the setup's own spans (`hostWorkflow.ts`) on a cell that is not running: relayed as they happen, the panel's first view
   * of the run was an idle one, ahead of the catalog's `run.tools`. They stay in the cell and ride the run's first LIVE
   * frame (the workflow delta from what each panel was sent); a setup that never opens the run is relayed once as it ends.
   */
  const opening = new Set<number>();
  /** The runs this host relays: subscribed while live, the recent ones replayed to a new panel. */
  const watches = createRunWatches(
    (chatId) => {
      if (!opening.has(chatId)) relay.sync(chatId);
      approvals.changed(chatId);
      logLlmFailures(getRunSnapshot(chatId).trace);
    },
    relay.forget,
  );
  /** A Stop's latency, press → the run AND its sub-agent tree settled, as the `finish.user_stop` span (`stopLatency.ts`). */
  const treeBusy = (key: number): boolean => isBusy(key) || !!ports.startPending?.(key) || registry.liveDescendants(key).length > 0;
  const stopLatency = createStopLatency({
    busy: treeBusy,
    sink: key => ({
      workflow(metric) {
        runWorkflowSink(key).workflow?.(metric);
        if (metric.status === "running") return;
        // A grandchild can settle after the root released its relay subscription and saved its history.
        relay.sync(key);
        if (!metric.runId) return;
        const row = workflowMetricRow(metric.runId, [metric]);
        const chatId = savedChatOf(key, registry.lineageOf(key));
        if (row) return ports.persistence.sendMessages(chatId, [row]).then(() => undefined)
          .catch(error => hostLog(`[workflow] could not save Stop latency: ${messageOf(error)}`));
      },
    }),
  });
  const offStore = subscribeRunStore(() => {
    ports.onRunsChanged?.(getGlobalRunState());
    stopLatency.changed();
  });

  /** The server chat a run lives in — its owner's, for a sub-agent. */
  const chatOf = (p: RunSpec): number => savedChatOf(p.chatId, p.child?.lineage);
  const announce = (chatId: number): void => {
    broadcast({ type: "run.children", chatId, children: registry.viewsIn(chatId) });
    stopLatency.changed();
  };
  /** Chats with a turn being set up or run by THIS host — claimed before the async setup. */
  const active = new Set<number>();
  /** The claimed keys whose loop has not ENDED yet — before it starts, a steer is heard at turn 1. */
  const settingUp = new Set<number>();
  /** Is the key claimed - setting up, running or unwinding, by this host or any other path? */
  const isBusy = (key: number): boolean => active.has(key) || isRunning(key);
  /** Set by `dispose`: a turn that was waiting must not start a run on a host that is gone. */
  let disposed = false;
  /** A turn for a key whose run is live waits here, never dropped (`runTurnQueue.ts`). */
  const turnQueue = createTurnQueue<{ spec: RunSpec; runId: string }>({ isRunning, isLive: isBusy, subscribe: subscribeRun, run: ({ spec, runId }) => run(spec, runId) });

  /**
   * ONE run entry for every run: a chat's turn, a sub-agent (its key is its own, its
   * chat is its owner's), and an idle owner woken by a child's report.
   */
  const run = async (p: RunSpec, runId = newBrainRunRef()): Promise<void> => {
    if (disposed) return;
    const key = p.chatId;
    watches.watch(key);
    // A run is live on this key (a second tab, a double submit, a steer turn re-submitted as
    // the run that woke for it ends): parking before the setup keeps the live run's Auto flag.
    if (active.has(key)) return turnQueue.park(key, { spec: p, runId });
    if (isRunning(key)) {
      const idle = await turnQueue.whenIdle(key);
      // The wait also ends because the host was disposed; a disposed host starts nothing.
      return disposed || !idle ? undefined : run(p, runId);
    }
    active.add(key);
    settingUp.add(key);
    opening.add(key);
    // A new run of the key: a previous Stop's hold on child-report wakes is lifted (`childRunHost.wake`).
    childHost.runStarted?.(key);
    stopLatency.noteRun(key, runId);
    // What a child derives from and a wake restarts with; the turn's own seed, research and
    // message are never reused (a wake passes the next turn), so they are not kept.
    const { seed: _seed, priorResearch: _prior, userTurn: _turn, seedIds: _ids, injectedTurnIds: _injected, userTurnMessageId: _turnId, ...kept } = p;
    specs.set(key, kept);
    try {
      await runTurn(p, runId);
    } finally {
      // The setup ended without opening the run (a Stop during it, a step that threw): what it wrote (its spans, the
      // stopped turn) reaches the panels once, before `run.settled` / `run.failed` and while the key is still watched.
      if (opening.delete(key)) relay.sync(key);
      active.delete(key);
      settingUp.delete(key);
      // Settled: stop pinning its cell. Before `afterRun`, whose wake re-watches the key.
      watches.release(key);
      // The owner run ended: what its flow state kept (writers, notices told) goes with it once no child is live or unreported.
      childHost.ownerEnded?.(key);
      // What the run held outside the loop (its background jobs) dies with it.
      ports.settleRun?.(key);
      // Settle the shared inbox for child reports and a person's direction before parked turns.
      // A Stop drops the inbox and any previously parked turns.
      steering.settled(key);
      turnQueue.settled(key);
      // The key is no longer claimed: a Stop waiting on it (or on its owner's tree) may now be settled.
      stopLatency.changed();
    }
  };

  const runTurn = async (p: RunSpec, runId?: string): Promise<void> => {
    const key = p.chatId;
    const chatId = chatOf(p);
    // Read at each call (never captured): a switch flipped mid-run, or before this sub-agent started, is honoured on the next approval.
    // An audit is an internal run with its own explicit value: the person's per-chat switch neither seeds nor drives it.
    const autoOn = (): boolean => (p.audit ? p.autoApprove : auto.forRun(key, p.child?.lineage, p.autoApprove));
    // Where THIS run begins in the cell's persisted-rows buffer (which outlives runs): its answer is read after this point.
    const startedAt = new Date().toISOString();
    const seenRows = appendedIdsOf(getRunSnapshot(key));
    const root = ports.workspaceRoot();
    const asked = askedText(p.userTurn);
    if (asked) notesFor(key).setPrompt(asked);
    // What the context pack, recall and repo resolution read: a bare "implement" anchored to the real earlier ask.
    const contextAsk = anchoredAsk(p);
    const projectId = p.projectId ?? undefined;
    // E3: the run's default checkout, resolved ONCE and in parallel with the setup below;
    // a tool call waits for it (the port bounds itself), a failure means "none".
    const repo = startRunRepo(ports, { ...(projectId != null ? { projectId } : {}), ...(contextAsk ? { request: contextAsk } : {}) });
    // Each setup step is timed into the run's own cell, so the execution path shows where a slow start went (`hostWorkflow.ts`).
    const ownerRunId = p.child?.lineage.ownerRunId;
    const measure = hostWorkflow(key, { ...(runId ? { runId } : {}), executor: KERNEL_EXECUTOR, ...(ownerRunId ? { parentRunId: String(ownerRunId) } : {}) });
    // A Stop pressed DURING the setup ends it after the step in flight: no further setup step (a catalog build, a model probe)
    // runs, and the loop never starts. Checked after EACH step, not once at the end (`settled` drops what waits).
    const halted = async (): Promise<boolean> => {
      if (!steering.stopped(key)) return false;
      approvals.forget(key);
      await stopBeforeStart(key, chatId, ports.persistence, undefined, runId);
      return true;
    };
    // Governance FIRST: an unreadable policy throws here and the run never starts.
    const gates = (await measure("host_policy_gates", () => ports.policyGates?.(projectId))) ?? [];
    if (await halted()) return;
    const directives = await measure("host_directives", () => ports.directives?.(p.child ? "subagent" : "run", p.chatMode));
    if (await halted()) return;
    // The workspace as it is NOW, handed to the run as data: `prepareBrainRun` puts it in the prompt.
    const grounding = await measure("host_grounding", () => ports.grounding?.());
    if (await halted()) return;

    // The run's chat OFF this machine (PRD 36) — bound now when signed in, bounded by
    // `CHAT_IDENTITY_TIMEOUT_MS`: a slow/unreachable identity endpoint degrades the run
    // to the UNBOUND identity (local path) instead of holding it. Without the port the
    // chat id is itself a server chat (and is what the server calls name).
    const identity = await measure("host_identity_bind", () => bindIdentityWithin(
      ports.chatIdentity ? () => ports.chatIdentity!(chatId) : undefined,
      ports.chatIdentityTimeoutMs ?? CHAT_IDENTITY_TIMEOUT_MS,
    ));
    if (await halted()) return;
    const serverChatId = identity ? identity.serverChatId : chatId;
    // THIS run's sub-agents — and, for a sub-agent, its own (the pointer nests). Read at
    // call time: the run's abort controller is created by `startRun`, after this catalog.
    const children = childControls(childHost, ownerOfRun(p, OWNER_NAME, runId));
    // The run's tool surface: its catalog, the gated runner and the confirm predicate (`hostRunTools.ts`).
    const { defs, runTool, needsConfirm, onToolsRequested, onToolAbandoned, onToolDispatching, onToolsSettled } = await measure("host_tool_catalog", () => bindHostRunTools(ports, p, { key, chatId, projectId, root, gates, directives, repo, identity, children, autoOn, broadcast, approvals }));
    if (await halted()) return;
    // The run's model choice, transport and failover policy (`runModelSetup.ts`).
    const { pick, usage, stream, settings, requestFields: modelFields } = await measure("host_model_setup", () => setupRunModel(ports, p, key, chatId, projectId, broadcast));
    if (await halted()) return;
    const runSettings = runRequestFields(settings);
    // The workspace's hooks, then the citation check. Code health is NOT a stop hook: it rides `codeHealth` below, the finish
    // policy's one route.
    const onStop = composeStopHooks(
      directives?.hooks.onStop,
      p.child ? undefined : ports.groundingStop?.(root || undefined),
    );
    const codeHealth = p.child ? undefined : ports.codeHealth?.(root || undefined, runId);
    try {
      // Stopped during the last setup step: the loop never starts (`settled` drops what waits).
      if (await halted()) return;
      // The run opens: from here every change of its cell is relayed, and the first (live) frame carries the setup's spans.
      opening.delete(key);
      // Gates, the workspace's rules and the grounding map go to the run as DATA; the brain
      // assembles the one opening prompt (`openingSections.ts`). They are the host's: whatever
      // the panel posted under these keys is overwritten.
      await startRun(key, {
        ...(runId ? { runId } : {}),
        // The surface this run came in through: the label its uniform outcome row carries (telemetry only; nothing branches on it).
        entryPoint: "vscode",
        hostEnforcesGovernance: true,
        // The prompt, the opening data (gates, rules, Agent Flow, grounding) and the tool surface (`runOpeningFields.ts`).
        ...runOpeningFields(p, { defs, gates, directives, grounding }),
        // Only this workspace's tools feed the run's record: a remote platform call acted
        // elsewhere, and must not land in the workspace's note or code map.
        knowledge: recordingOnly(notesFor(key), (name) => !defs.find((d) => d.name === name)?.remote),
        ...modelFields,
        runTool,
        needsConfirm,
        // Heard before any call of the turn is approved, so a spawn's writer is claimed ahead of its approval card.
        onToolsRequested,
        onToolAbandoned,
        // The call that dispatches next, and the step's end (every claim its calls left untaken is settled).
        onToolDispatching,
        onToolsSettled,
        // PRD 45 ship-gate ports: post-edit diagnostics, the outgoing gate, the reviewer (PRD 46 §3.6).
        ...(ports.shipPorts && root ? ports.shipPorts({
          root,
          stream: ports.reviewStream ? ports.recordUsage?.(ports.reviewStream, usage) ?? ports.reviewStream : stream,
          specificModel: pick.modelStrict && pick.routingMode !== "byo_pool" ? pick.model : undefined,
          ...(settings ? { settings } : {}),
        }) : {}),
        // An owner never ends while sub-agents it started are still working (`liveChildrenFinish.ts`): a late report
        // would otherwise wake it into a new run with no ask of its own. Stop-requested children do not hold it, and hung
        // ones are stopped after `MAX_STALLED_HOLDS` holds without progress, so the hold always has an exit.
        liveChildren: ownerFinishHold(childHost, key),
        stream,
        persistence: ports.persistence,
        onActivity: () => ports.onChatsChanged?.(),
        ...(identity ? { serverChatId: identity.serverChatId, ...(identity.clientChatId ? { clientChatId: identity.clientChatId } : {}) } : {}),
        ...(p.evermind && projectId != null ? { evermind: ports.evermind(projectId, serverChatId) } : {}),
        // Project memory + platform context and the task context pack (PRD 35 E2), so the
        // run starts from what the project already knows instead of rediscovering it with
        // tool calls; and the BYO preflight (E7), said before turn 1 (`runSetup.ts`).
        ...runContextFields(ports, {
          ...(projectId != null ? { projectId } : {}),
          chatId,
          serverChatId,
          request: contextAsk ?? "",
          memory: p.evermind,
          ...(p.turnContext ? { turnContext: p.turnContext } : {}),
        }),
        ...specRequestFields(p),
        ...(ports.reportOutcome ? { reportOutcome: (o: BrainRunOutcome) => ports.reportOutcome!(o) } : {}),
        ...(ports.reportRunRecord ? { reportRunRecord: (record: Parameters<NonNullable<BrainRunHostPorts["reportRunRecord"]>>[0]) => ports.reportRunRecord!(record) } : {}),
        ...runSettings,
        ...chatLedgerRequest(ports, chatId),
        // The workspace's stop hooks (hooks.json, then the editor's grounding stop). Code health is the finish policy's `codeHealth` port, not a stop hook.
        ...(onStop ? { onStop } : {}),
        ...(codeHealth ? { codeHealth } : {}),
      });
    } finally {
      // The loop has ended: a steer from here on is sent on once the run has settled.
      settingUp.delete(key);
      approvals.forget(key);
      await flushNote(key, chatId, { memory: p.evermind, ...(projectId != null ? { projectId } : {}), ...(runId ? { runId } : {}) }, { startedAt, seen: seenRows });
      // The workspace's runEnd hooks — after the run, never holding its settle.
      void directives?.hooks.onRunEnd();
    }
  };

  const start = async (payload: RunSpec, runId?: string): Promise<void> => {
    hostAuto.noteStart(payload);
    try {
      await run(payload, runId);
      broadcast({ type: "run.settled", chatId: payload.chatId });
    } catch (e) {
      // The loop reports its own failures on the run cell; this is the rarer case of
      // the run never starting (the tool catalog or transport could not be built).
      broadcast({ type: "run.failed", chatId: payload.chatId, error: messageOf(e) });
    }
  };

  const childHost = createChildRunHost({
    registry,
    specOf: (key) => specs.get(key),
    onDescendantStop(key) {
      ports.holdDescendantStop?.(key);
      steering.markStopped(key);
    },
    // `builderforce.models.subagent` — what a sub-agent codes on unless its owner's pick is strict.
    ...(ports.runSettings ? { subagentModel: async () => (await ports.runSettings!()).subagentModel } : {}),
    start: ports.startThrough ?? start,
    ...(ports.startLocalAgent ? { startLocalAgent: ports.startLocalAgent } : {}),
    ...(ports.sameModelReview ? { sameModelReview: ports.sameModelReview } : {}),
    wakeFailed: (chatId, error) => {
      broadcast({ type: "run.failed", chatId, error: messageOf(error) });
    },
    isBusy,
    autoApproveOf: hostAuto.autoApproveOf,
    persistence: ports.persistence,
    announce,
    ...(ports.childLedger ? { ledger: ports.childLedger } : {}),
    // Where a child's collected data is saved for its owner to read_file.
    workspaceRoot: () => ports.workspaceRoot() || undefined,
  });
  const steering = createRunSteer({
    registry,
    childHost,
    isBusy,
    owns: key => active.has(key),
    isSettingUp: (key) => settingUp.has(key),
    // A Stop ends the conversation's work: the turns parked behind the run go with it.
    dropParked: (key) => turnQueue.drop(key),
    ownerName: OWNER_NAME,
  });

  return {
    noteExecution: stopLatency.noteRun,
    gateSettled: stopLatency.changed,
    start,
    broadcast,
    relayEngineRun(chatId) {
      watches.watch(chatId);
      return { broadcast, release: () => watches.release(chatId) };
    },
    // A sub-agent's Stop is its own run's Stop, marked as on purpose so it reports
    // "stopped" rather than "failed".
    stop: (runKey) => {
      // Measured from the press (before anything is torn down) until the tree is quiet.
      stopLatency.stopped(runKey);
      steering.stop(runKey);
    },
    chatClosed: (chatId) => {
      // The chat's OWN run stops first, whether or not it ever spawned (a chat with no flow state is invisible to the child host's
      // owner sweep), then every owner in its tree is stopped and released.
      steering.stop(chatId);
      childHost.chatClosed?.(chatId);
      // A deleted or archived chat's Auto word goes with it.
      hostAuto.chatClosed(chatId);
    },
    chatDisposed: (chatId) => childHost.chatDisposed?.(chatId),
    confirm: (runKey, ok) => resolveRunConfirm(runKey, ok),
    // A settled run is no longer subscribed, so its cleared error is relayed here.
    clearError: (runKey) => {
      clearRunError(runKey);
      relay.sync(runKey);
    },
    // The person's words at a run — steer, stop, or its next turn (`runSteer.ts`); `steerTurns`: several, one continuation.
    steer: steering.steer, steerTurns: steering.steerTurns,
    registerApprover: approvals.register,
    childControls(owner, base, approve) {
      // Registered so a child can derive from it; never woken — its turns are the editor's.
      specs.set(owner.key, { ...base, chatId: owner.key, wakeable: false });
      if (approve) approvals.register(owner.rootChatId, approve);
      return childControls(childHost, owner);
    },
    // The person's word on the switch: remembered, and (ON) answering what the conversation is paused on (`hostAutoApprove.ts`).
    setAutoApprove: hostAuto.setAutoApprove,
    resync: (runKey) => relay.resync(runKey),
    attach(sink) {
      const known = watches.known();
      const detach = relay.attach(sink, known);
      for (const chatId of known) if (chatId > 0) sink.post({ type: "run.children", chatId, children: registry.viewsIn(chatId) });
      return detach;
    },
    isBusy,
    flush: async () => {
      await ports.childLedger?.flush();
    },
    dispose() {
      disposed = true;
      childHost.dispose?.();
      stopLatency.dispose();
      turnQueue.dispose();
      offStore();
      watches.dispose();
      relay.dispose();
    },
  };
}
