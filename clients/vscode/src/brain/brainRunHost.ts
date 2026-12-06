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
  gatewayModelWindows,
  getGlobalRunState,
  getRunSnapshot,
  isFailedToolResult,
  isRunning,
  nextFallbackModel,
  resolveRunConfirm,
  runAbortSignal,
  savedChatOf,
  startRun,
  stopBeforeStart,
  subscribeRun,
  subscribeRunStore,
  type BrainRunOutcome,
} from "@seanhogg/builderforce-brain-embedded";
import { newBrainRunRef } from "@builderforce/agent-run";
import type { ToolDef } from "../tools/fileTools";
import type { ShipPolicy } from "@builderforce/run-guards";
import { approvalRequestFor, argsRecord, createNativeRunTool, nativeNeedsConfirm, nativeToolSpecs, toolLabel } from "../native/nativeRunTool";
import { chatLedgerRequest } from "../run/runUsageLedgerPorts";
import { RunKnowledgeRecorder, recordingOnly } from "@builderforce/agent-tools";
import { resolveName } from "@seanhogg/builderforce-mcp";
import { createChildRuns } from "../child/childRuns";
import { createRunRelay } from "../run/runRelay";
import { createLlmFailureLogger } from "../models/llmFailureLog";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { readOrDegrade } from "../shared/degradedRead";
import { childControls, ownerFinishHold } from "../child/childRunSpawner";
import { createChildRunHost, ownerOf, type RunSpec } from "../child/childRunHost";
import { createChildApprovalRelay } from "../child/childApprovalRelay";
import { createRunWatches } from "../run/runWatches";
import { finishedRun } from "@builderforce/agent-run/memory";
import { appendedIdsOf, settledAnswerOf } from "../run/hostRunLifecycle";
import { OWNER_NAME, type BrainRunHost, type BrainRunHostPorts, type RunNoteOptions, type ToolRunInfo } from "./brainRunHostContract";
import type { PlatformChatIdentity } from "../platform/platformTools";
import { runContextFields, startRunRepo } from "../run/runSetup";
import { runRequestFields } from "../models/stageModels";
import { createRunSteer } from "../run/runSteer";
import { composeStopHooks } from "../runDelta/codeHealthStop";
import { createTurnQueue } from "../run/runTurnQueue";
import { askedText } from "../run/runAsked";
import { fallbackDetail } from "../models/modelFallbackDetail";

export { syncMessageFor } from "./brainRunHostProtocol";
export type { RunHostMessage, RunSink, RunSyncMessage, RunToolMessage, SinkEntry, WebviewRunStart } from "./brainRunHostProtocol";
export { OWNER_NAME } from "./brainRunHostContract";
export type { BrainRunHost, BrainRunHostPorts, RunContextPack, RunNoteOptions, ToolRunInfo } from "./brainRunHostContract";

/**
 * PRD 36: the default upper bound (ms) on the identity bind a run awaits before turn 1.
 * The bind reaches over the network (`chatIdentity`); a slow or unreachable endpoint
 * must degrade the run to the UNBOUND identity (local path), never hold it.
 */
export const CHAT_IDENTITY_TIMEOUT_MS = 5_000;

/**
 * The identity bind, bounded. Resolves to the bound identity when the bind lands in
 * time; on a timeout OR a rejected bind (the same shape a dead endpoint reports) it
 * resolves to `undefined` = UNBOUND, so the run proceeds on the local chat id instead
 * of hanging. Never rejects — a bind failure is a degradation, not a run failure.
 */
async function bindIdentityWithin(
  bind: (() => Promise<{ serverChatId: number | null; clientChatId?: string }>) | undefined,
  timeoutMs: number,
): Promise<{ serverChatId: number | null; clientChatId?: string } | undefined> {
  if (!bind) return undefined;
  return readOrDegrade("chat identity bind", bind, timeoutMs, undefined, "the run uses the unbound local chat id");
}

export function createBrainRunHost(ports: BrainRunHostPorts): BrainRunHost {
  const relay = createRunRelay();
  /** A failed model call (`llm.complete` error step) is one line in the output channel - the webview's banner cannot carry the request detail. */
  const logLlmFailures = createLlmFailureLogger(hostLog);
  const notes = new Map<number, RunKnowledgeRecorder>();
  /** Live per-run gate flags; `needsConfirm` reads them so a switch flipped mid-run
   *  takes effect on the NEXT call instead of after the run (the shared gate's rule). */
  const flags = new Map<number, { autoApprove: boolean }>();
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

  const { broadcast } = relay;
  /** The runs this host relays: subscribed while live, the recent ones replayed to a new panel. */
  const watches = createRunWatches(
    (chatId) => {
      relay.sync(chatId);
      approvals.changed(chatId);
      logLlmFailures(getRunSnapshot(chatId).trace);
    },
    relay.forget,
  );
  const offStore = subscribeRunStore(() => ports.onRunsChanged?.(getGlobalRunState()));

  const notesFor = (chatId: number): RunKnowledgeRecorder => {
    let n = notes.get(chatId);
    if (!n) {
      n = new RunKnowledgeRecorder();
      notes.set(chatId, n);
    }
    return n;
  };

  const flushNote = async (runKey: number, chatId: number, opts: RunNoteOptions, since: { startedAt: string; seen: ReadonlySet<number> }): Promise<void> => {
    const n = notes.get(runKey);
    // Dropped even when empty: a recorder per key that never noted anything is still a recorder.
    notes.delete(runKey);
    if (!n || n.isEmpty) return;
    try {
      // The note and the code map are written on every outcome; what the run LEARNED (and the final answer a read-only
      // investigation learns from) belongs to a completed run, read from THIS run's rows only (`settledAnswerOf`).
      const { learn, answer } = settledAnswerOf(chatId, getRunSnapshot(runKey), since.startedAt, since.seen);
      await ports.sessionNote?.(chatId, finishedRun(n, answer), { ...opts, learn });
    } catch (error) {
      // A note is best-effort — never a run failure — but a failed one is reported, not skipped.
      hostLog(`[run note] not written for chat ${chatId}: ${messageOf(error)}`);
    }
  };

  /** The server chat a run lives in — its owner's, for a sub-agent. */
  const chatOf = (p: RunSpec): number => savedChatOf(p.chatId, p.child?.lineage);
  const announce = (chatId: number): void => broadcast({ type: "run.children", chatId, children: registry.viewsIn(chatId) });
  /** Chats with a turn being set up or run by THIS host — claimed before the async setup. */
  const active = new Set<number>();
  /** The claimed keys whose loop has not ENDED yet — before it starts, a steer is heard at turn 1. */
  const settingUp = new Set<number>();
  /** Is the key claimed - setting up, running or unwinding, by this host or any other path? */
  const isBusy = (key: number): boolean => active.has(key) || isRunning(key);
  /** Set by `dispose`: a turn that was waiting must not start a run on a host that is gone. */
  let disposed = false;
  /** A turn for a key whose run is live waits here, never dropped (`runTurnQueue.ts`). */
  const turnQueue = createTurnQueue<RunSpec>({ isRunning, isLive: isBusy, subscribe: subscribeRun, run: (spec) => run(spec) });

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
    if (active.has(key)) return turnQueue.park(key, p);
    if (isRunning(key)) {
      await turnQueue.whenIdle(key);
      // The wait also ends because the host was disposed; a disposed host starts nothing.
      return disposed ? undefined : run(p, runId);
    }
    active.add(key);
    settingUp.add(key);
    // What a child derives from and a wake restarts with; the turn's own seed, research and
    // message are never reused (a wake passes the next turn), so they are not kept.
    const { seed: _seed, priorResearch: _prior, userTurn: _turn, seedIds: _ids, injectedTurnIds: _injected, userTurnMessageId: _turnId, ...kept } = p;
    specs.set(key, kept);
    try {
      await runTurn(p, runId);
    } finally {
      active.delete(key);
      settingUp.delete(key);
      // Settled: stop pinning its cell. Before `afterRun`, whose wake re-watches the key.
      watches.release(key);
      // What the run held outside the loop (its background jobs) dies with it.
      ports.settleRun?.(key);
      // Settle the shared inbox for child reports and a person's direction before parked turns.
      // A Stop drops the inbox and any previously parked turns.
      steering.settled(key);
      turnQueue.settled(key);
    }
  };

  const runTurn = async (p: RunSpec, runId?: string): Promise<void> => {
    const key = p.chatId;
    const chatId = chatOf(p);
    const flag = { autoApprove: p.autoApprove };
    flags.set(key, flag);
    // Where THIS run begins in the cell's persisted-rows buffer (which outlives runs): its answer is read after this point.
    const startedAt = new Date().toISOString();
    const seenRows = appendedIdsOf(getRunSnapshot(key));
    const root = ports.workspaceRoot();
    const asked = askedText(p.userTurn);
    if (asked) notesFor(key).setPrompt(asked);
    const projectId = p.projectId ?? undefined;
    // E3: the run's default checkout, resolved ONCE and in parallel with the setup below;
    // a tool call waits for it (the port bounds itself), a failure means "none".
    const repo = startRunRepo(ports, { ...(projectId != null ? { projectId } : {}), ...(asked ? { request: asked } : {}) });
    // Governance FIRST: an unreadable policy throws here and the run never starts.
    const gates = (await ports.policyGates?.(projectId)) ?? [];
    const directives = await ports.directives?.(p.child ? "subagent" : "run");
    // The workspace as it is NOW, handed to the run as data: `prepareBrainRun` puts it in the prompt.
    const grounding = await ports.grounding?.();

    // What a finished tool call means to this host — the knowledge loop, the Changes
    // view and the panel's feed. A sub-agent's calls are its own run's, read the same way.
    const recordToolRun = (def: ToolDef, record: Record<string, unknown>, out: unknown): void => {
      const ok = !isFailedToolResult(out);
      const name = def.name;
      // The knowledge record itself is kept by the loop (`knowledge` below, successes
      // only), so the per-turn ledger and this run's note + code map are ONE record.
      const info: ToolRunInfo = { chatId, name, args: record, mutating: def.mutating, remote: !!def.remote, ok };
      ports.onToolRun?.(info);
      broadcast({ type: "run.tool", chatId, name, mutating: def.mutating, remote: !!def.remote, ok, label: toolLabel(defs, name, record) });
    };

    // The run's chat OFF this machine (PRD 36) — bound now when signed in, bounded by
    // `CHAT_IDENTITY_TIMEOUT_MS`: a slow/unreachable identity endpoint degrades the run
    // to the UNBOUND identity (local path) instead of holding it. Without the port the
    // chat id is itself a server chat (and is what the server calls name).
    const identity = await bindIdentityWithin(
      ports.chatIdentity ? () => ports.chatIdentity!(chatId) : undefined,
      ports.chatIdentityTimeoutMs ?? CHAT_IDENTITY_TIMEOUT_MS,
    );
    const serverChatId = identity ? identity.serverChatId : chatId;
    // THIS run's sub-agents — and, for a sub-agent, its own (the pointer nests). Read at
    // call time: the run's abort controller is created by `startRun`, after this catalog.
    const children = childControls(childHost, ownerOf(p, OWNER_NAME));
    // A sub-agent is a clone of its owner: the same catalog, built the same way.
    // The chat's Memory switch (`p.evermind`) gates the memory TOOLS as well as the
    // loop's recall: "off" must mean the run neither reads nor writes project memory.
    // A sub-agent shares its owner's chat: it runs in the owner's Brain chat, so it
    // is threaded the SAME chat identity and translates `chatId` args through it too.
    const opts: { memory: boolean; audit?: { auditId: string; runId: string }; chatIdentity?: PlatformChatIdentity } =
      { memory: p.evermind, ...(p.audit ? { audit: p.audit } : {}), ...(identity ? { chatIdentity: { localChatId: chatId, serverChatId: identity.serverChatId, ...(identity.clientChatId ? { clientChatId: identity.clientChatId } : {}) } } : {}) };
    const defs = await ports.tools(projectId, children, () => runAbortSignal(key), opts);
    broadcast({ type: "run.tools", chatId: key, count: defs.length });
    const native = createNativeRunTool({
      defs,
      root,
      ...(gates.length ? { gates } : {}),
      ...(directives ? { hooks: directives.hooks } : {}),
      events: { onToolStart: () => undefined, onToolResult: () => undefined },
      labels: ports.labels,
      defaultRepo: repo.current,
      // The run owns the background jobs its calls start; they die when it settles.
      runKey: key,
    });
    // `signal` is the call's Stop (the run's, or the step's when a steer may interrupt it).
    const runTool = async (name: string, args: unknown, signal?: AbortSignal): Promise<unknown> => {
      const def = defs.find((d) => d.name === name);
      await repo.ready;
      // Every other call is lent the RUN's Stop, so Stop reaches every tool.
      const out = await native(name, args, signal ?? runAbortSignal(key));
      if (def) recordToolRun(def, argsRecord(args), out);
      return out;
    };
    // The gate reads the LIVE flag: `nativeNeedsConfirm` is the one predicate every
    // host surface shares, re-bound per call so a mid-run switch is honoured. The run hands
    // it its narrowed ship policy (PRD 48): a publish that policy allows needs no card.
    const needsConfirm = (req: { name: string; args: unknown; shipPolicy?: ShipPolicy }): boolean =>
      nativeNeedsConfirm(defs, flag.autoApprove ? "acceptEdits" : "ask", gates)(req);
    approvals.describeWith(key, (name, args, evidence) => approvalRequestFor(defs, gates, name, args, evidence));
    // A Hybrid pick that failed and was answered with Auto is announced to THIS chat's
    // panel, which shows the one-line notice — a fallback is never silent.
    // A sub-agent's stream stays silent: its parent run already told the person.
    // THE run's model choice, decided ONCE here (the panel posted its raw pick and the persona's model as data): the request below and
    // the transport both take this one choice. A sub-agent keeps the pick its owner handed it (`modelForChildRun`).
    const choice = !p.child ? await ports.modelChoice?.(p.personaModel) : undefined;
    const pick: { model?: string; modelStrict?: boolean; routingMode?: "auto" | "byo_pool" } = choice ?? p;
    const transport = await ports.stream(p.child ? undefined : (event) => broadcast({ type: "run.modelFallback", chatId: key, from: event.from, reason: fallbackDetail(event) }), choice);
    const usage = { chatId, runKey: key, ...(p.chatMode ? { mode: p.chatMode } : {}) };
    const stream = ports.recordUsage?.(transport, usage) ?? transport;
    const onDeviceTasks = ports.onDeviceTasksFor?.({ chatId, runKey: key }) ?? ports.onDeviceTasks;
    const surface = p.modelSurface ?? null;
    const settings = await ports.runSettings?.(projectId);
    const runSettings = runRequestFields(settings);
    const onStop = composeStopHooks(directives?.hooks.onStop, p.child ? undefined : ports.codeHealthStop?.(root || undefined, runId));
    try {
      // Stopped during the setup above: the loop never starts (`settled` drops what waits).
      if (steering.stopped(key)) return void (await stopBeforeStart(key, chatId, ports.persistence, undefined, runId));
      // Gates, the workspace's rules and the grounding map go to the run as DATA; the brain
      // assembles the one opening prompt (`openingSections.ts`). They are the host's: whatever
      // the panel posted under these keys is overwritten.
      await startRun(key, {
        ...(runId ? { runId } : {}),
        // The surface this run came in through: the label its uniform outcome row carries (telemetry only; nothing branches on it).
        entryPoint: "vscode",
        hostEnforcesGovernance: true,
        resolvedSystemPrompt: p.systemPrompt,
        opening: { ...p.opening, gates, ...(directives?.rules ? { rules: directives.rules } : {}), ...(grounding ? { grounding } : {}) },
        // Only this workspace's tools feed the run's record: a remote platform call acted
        // elsewhere, and must not land in the workspace's note or code map.
        knowledge: recordingOnly(notesFor(key), (name) => !defs.find((d) => d.name === name)?.remote),
        tools: nativeToolSpecs(defs),
        // Local-domain substitutions keep their local names even when they started from a relay entry.
        wireToolNames: defs.flatMap(({ name, remote, wireName }) =>
          wireName && (remote || resolveName(wireName)?.source === "memory") ? [{ name, wireName }] : []),
        ...(pick.model ? { model: pick.model } : {}),
        ...(pick.modelStrict != null ? { modelStrict: pick.modelStrict } : {}),
        ...(pick.routingMode ? { routingMode: pick.routingMode } : {}),
        ...(pick.modelStrict ? {} : { pickFallbackModel: (tried: readonly string[]) => nextFallbackModel(surface, tried) }),
        // The surface's connected-account windows and the live on-device runtimes: a
        // failover onto a smaller model (cloud or local) is packed for it.
        windowSources: {
          cloud: gatewayModelWindows(surface),
          ...(ports.localProbes ? { probes: ports.localProbes } : {}),
          ...(ports.localModels ? { models: ports.localModels } : {}),
        },
        // Summaries (the fold, the hand-off note) try `bfi serve` / the local engines first (PRD 42 · C2).
        ...(onDeviceTasks ? { onDeviceTasks } : {}),
        ...(p.maxTokens ? { maxTokens: p.maxTokens } : {}),
        ...(p.reasoning ? { reasoning: p.reasoning } : {}),
        runTool,
        needsConfirm,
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
          request: asked ?? "",
          memory: p.evermind,
          ...(p.turnContext ? { turnContext: p.turnContext } : {}),
        }),
        ...(p.seed ? { seed: p.seed } : {}),
        ...(p.priorResearch ? { priorResearch: p.priorResearch } : {}),
        ...(p.userTurn != null ? { userTurn: p.userTurn } : {}),
        ...(p.seedIds ? { seedIds: p.seedIds } : {}),
        ...(p.injectedTurnIds?.length ? { injectedTurnIds: p.injectedTurnIds } : {}),
        ...(p.userTurnMessageId != null ? { userTurnMessageId: p.userTurnMessageId } : {}),
        projectId: p.projectId ?? null,
        ...(p.chatMode ? { chatMode: p.chatMode } : {}),
        ...(ports.reportOutcome ? { reportOutcome: (o: BrainRunOutcome) => ports.reportOutcome!(o) } : {}),
        ...(ports.reportRunRecord ? { reportRunRecord: (record: Parameters<NonNullable<BrainRunHostPorts["reportRunRecord"]>>[0]) => ports.reportRunRecord!(record) } : {}),
        ...(p.child ? { lineage: p.child.lineage } : {}),
        ...(p.childWorkRefs?.length ? { childWorkRefs: p.childWorkRefs } : {}),
        ...runSettings,
        ...chatLedgerRequest(ports, chatId),
        // The workspace's stop hooks first, then (top-level runs only) the FIX TURN: what the run's own changes made worse.
        ...(onStop ? { onStop } : {}),
      });
    } finally {
      // The loop has ended: a steer from here on is sent on once the run has settled.
      settingUp.delete(key);
      flags.delete(key);
      approvals.forget(key);
      await flushNote(key, chatId, { memory: p.evermind, ...(projectId != null ? { projectId } : {}), ...(runId ? { runId } : {}) }, { startedAt, seen: seenRows });
      // The workspace's runEnd hooks — after the run, never holding its settle.
      void directives?.hooks.onRunEnd();
    }
  };

  const start = async (payload: RunSpec, runId?: string): Promise<void> => {
    try {
      await run(payload, runId);
      broadcast({ type: "run.settled", chatId: payload.chatId });
    } catch (e) {
      // The loop reports its own failures on the run cell; this is the rarer case of
      // the run never starting (the tool catalog or transport could not be built).
      broadcast({ type: "run.failed", chatId: payload.chatId, error: messageOf(e) });
    }
  };

  /** The Auto switch of a chat right now: its live run's, else the one it last ran with. */
  const autoApproveOf = (chatId: number): boolean => flags.get(chatId)?.autoApprove ?? specs.get(chatId)?.autoApprove ?? false;

  const childHost = createChildRunHost({
    registry,
    specOf: (key) => specs.get(key),
    // `builderforce.models.subagent` — what a sub-agent codes on unless its owner's pick is strict.
    ...(ports.runSettings ? { subagentModel: async () => (await ports.runSettings!()).subagentModel } : {}),
    start: ports.startThrough ?? start,
    wakeFailed: (chatId, error) => {
      broadcast({ type: "run.failed", chatId, error: messageOf(error) });
    },
    isBusy,
    autoApproveOf,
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
    isSettingUp: (key) => settingUp.has(key),
    // A Stop ends the conversation's work: the turns parked behind the run go with it.
    dropParked: (key) => turnQueue.drop(key),
    ownerName: OWNER_NAME,
  });

  return {
    start,
    broadcast,
    relayEngineRun(chatId) {
      watches.watch(chatId);
      return { broadcast, release: () => watches.release(chatId) };
    },
    // A sub-agent's Stop is its own run's Stop, marked as on purpose so it reports
    // "stopped" rather than "failed".
    stop: (runKey) => steering.stop(runKey),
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
    setAutoApprove(chatId, on) {
      // Remembered for the next run, a wake, and any child started later.
      const last = specs.get(chatId);
      if (last) specs.set(chatId, { ...last, autoApprove: on });
      // The switch covers the whole conversation: the chat's run AND its live sub-agents.
      for (const key of [chatId, ...registry.viewsIn(chatId).map((c) => c.key)]) {
        const flag = flags.get(key);
        // No live run for this key: nothing to move.
        if (!flag) continue;
        flag.autoApprove = on;
        // Flipping it ON answers the question THIS run is paused on — the same shortcut
        // the panel's switch always took, aimed at one conversation.
        if (on) resolveRunConfirm(key, true);
      }
    },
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
      turnQueue.dispose();
      offStore();
      watches.dispose();
      relay.dispose();
    },
  };
}
