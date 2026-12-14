import * as vscode from "vscode";
import type { BrainRunEngine, BrainRunPersistence, RunEngineControl, RunLineage } from "@seanhogg/builderforce-brain-embedded";
import { AUTHORED_BY_META_KEY, SUBAGENT_OF_META_KEY, savedChatOf, steerMetadata, stoppedTurnMetadata } from "@seanhogg/builderforce-brain-embedded";
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
import type { AcpAgentPool, AgentLauncher } from "../acp/acpAgentPool";
import type { AcpPermissionHandler } from "../acp/acpRuntimeClient";
import { autoApproveResponse, changesFiles, permissionResponseFor } from "../acp/acpTurnMapping";
import type { EngineRunRelay } from "../brain/brainRunHostContract";
import type { WebviewRunStart } from "../brain/brainRunHostProtocol";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { REPORT_NOW_STEER } from "../child/childDoneEvidence";
import { createRunUpdateMapper, promptBlocksFor } from "./acpRunMapping";
import { localAgentFailureMessage } from "./localAgentFailure";
import type { LocalAgentSessions } from "./localAgentSessions";
import { createAutoApproveState, type AutoApproveState } from "./autoApproveState";
import { argsPauseEvenInAuto } from "../native/autoPausePredicate";
import { measureWorkflow, recordWorkflowSpan, type WorkflowScope, type WorkflowSink } from "@builderforce/agent-run";
import { HOST_ENTRY_POINT, localAgentExecutorLabel } from "../run/runExecutor";

/** The run store, as a local-agent run uses it (`startEngineRun`, `stopRun`, `resolveRunConfirm` of brain-embedded). */
export interface LocalAgentRunStore {
  start(chatId: number, engine: BrainRunEngine): Promise<boolean>;
  stop(chatId: number): void;
  confirm(chatId: number, ok: boolean): void;
}

export interface LocalAgentRunPorts {
  agents: AgentLauncher;
  pool: Pick<AcpAgentPool, "runTurn">;
  sessions: Pick<LocalAgentSessions, "get" | "set">;
  /** Watch a chat's run cell and broadcast to the panels (`BrainRunHost.relayEngineRun`). */
  relay(chatId: number): EngineRunRelay;
  /** One message to every panel, for a run this runner does not (or no longer) watches: a refused start, a settle. */
  broadcast(message: RunHostMessage): void;
  store: LocalAgentRunStore;
  persistence: Pick<BrainRunPersistence, "sendMessages">;
  cwd(): string | undefined;
  /** A reply was saved to a chat: the Sessions list should refresh. */
  onChatsChanged?(): void;
  /** Every session update of a chat's turn, as it arrives (the Agent World's ACP adapter reads them). */
  onUpdate?(chatId: number, agentId: string, update: SessionUpdate): void;
  /** The chat's turn ended (settled, failed or stopped). */
  onTurnEnd?(chatId: number): void;
  /** The Auto switch's host state; the editor passes `hostAutoApprove`, the same one the Brain run host reads. Omitted ⇒ a private one. */
  autoApprove?: AutoApproveState;
  /** Where a run key's workflow spans go (`runWorkflowSink`): the turn's hops on the execution path. Omitted ⇒ not measured. */
  workflow?(chatId: number): WorkflowSink;
}

/** A local-agent turn: the panel's start, plus the lineage when a sub-agent runs on the agent (`RunSpec.child`). */
export type LocalAgentRunStart = WebviewRunStart & {
  /** `readOnly`: the slice's role does not change files, so the agent's file-changing permission requests are refused (host-set only). */
  child?: { lineage: RunLineage; readOnly?: boolean };
  /** The id the gated start opened this run under (`hostStartGate.ts`): its spans, journal row and change set share it. */
  runId?: string;
};

/** The webview's local-agent turns. Each verb answers whether the chat is one of ITS live runs, so the caller falls back to the Brain run host when not. */
export interface LocalAgentRuns {
  /** Resolves once the turn settles, with the failure it reported (also broadcast as `run.failed`), or undefined. */
  start(run: LocalAgentRunStart): Promise<string | undefined>;
  stop(chatId: number): boolean;
  confirm(chatId: number, ok: boolean): boolean;
  setAutoApprove(chatId: number, on: boolean): boolean;
  /** Is the chat one of this runner's live runs? */
  owns(chatId: number): boolean;
  /** Words said to a live run: ACP cannot take them mid-turn, so they wait (one text per chat, a second appended after a blank line) and are sent as the next prompt on the same session once the turn ends. */
  steer(chatId: number, text: string): void;
}

/**
 * Local ACP agents (Claude Code, Codex, ...) answering in a BuilderForce chat. The turn is hosted in the SAME run store a Brain run
 * lives in (`startEngineRun` on the chat's key), so the panel renders it by the existing `run.sync` relay - streamed text, trace
 * rows, the approval card - and Stop and the Auto switch reach it through the same cell. The persisted reply row is what a reload shows.
 */
export function createLocalAgentRuns(ports: LocalAgentRunPorts): LocalAgentRuns {
  /** The chats with a live local-agent run. The Auto switch is NOT kept per run: each approval reads the person's live one. */
  const live = new Set<number>();
  const auto = ports.autoApprove ?? createAutoApproveState();
  /** The words waiting to be the chat's next prompt. */
  const queued = new Map<number, string>();
  /** The chats whose paused approval is a destructive command: the Auto switch never answers it. */
  const askingDestructive = new Set<number>();

  const start = async (run: LocalAgentRunStart): Promise<string | undefined> => {
    const { chatId } = run;
    const agentId = run.localAgent ?? "";
    const busy = (): string => {
      const error = vscode.l10n.t("This chat is still working on an earlier message.");
      ports.broadcast({ type: "run.failed", chatId, error });
      return error;
    };
    // A second start touches nothing of the live run: not its watch (release is not ref-counted), not its ownership, not its queue.
    if (live.has(chatId)) return busy();
    // The panel's start is the person's word on the switch (a reopened panel's value replaces the stored one); a sub-agent's is its owner's.
    if (!run.child && !run.audit) auto.set(chatId, run.autoApprove);
    let relay: EngineRunRelay | undefined;
    let failure: string | undefined;
    let started = false;
    try {
      started = await ports.store.start(chatId, async (control) => {
        // Claimed only once the store accepted the run, so a refused start owns and releases nothing.
        live.add(chatId);
        const mine = (relay = ports.relay(chatId));
        failure = await turn(run, agentId, control, mine);
        // Steered words follow at once as the next prompt of the same session; a failed or stopped turn drops them.
        for (let next = queued.get(chatId); next !== undefined && failure === undefined && !control.signal.aborted; next = queued.get(chatId)) {
          queued.delete(chatId);
          await saveSteer(chatId, next, control);
          failure = await turn({ ...run, userTurn: next, turnContext: undefined }, agentId, control, mine);
        }
      });
    } catch (error) {
      hostLog(`[local agent] run for chat ${chatId} failed to start: ${messageOf(error)}`);
      failure = messageOf(error);
    } finally {
      if (relay) {
        live.delete(chatId);
        queued.delete(chatId);
        relay.release();
      }
    }
    if (!started && failure === undefined) return busy();
    ports.broadcast(failure === undefined ? { type: "run.settled", chatId } : { type: "run.failed", chatId, error: failure });
    return failure;
  };

  /** The steered words, saved as the person's own row before the turn they start (the row a Brain run's steer saves), and spliced into the live transcript. */
  const saveSteer = async (chatId: number, text: string, control: RunEngineControl): Promise<void> => {
    try {
      const [row] = await ports.persistence.sendMessages(chatId, [{ role: "user", content: text, metadata: steerMetadata({}) }]);
      if (row) control.append(row);
    } catch (error) {
      hostLog(`[local agent] the steered message of chat ${chatId} was not saved: ${messageOf(error)}`);
    }
  };

  /** One turn on the agent; answers the failure to report, or undefined when it ended well or was stopped. */
  const turn = async (
    run: LocalAgentRunStart,
    agentId: string,
    control: RunEngineControl,
    relay: EngineRunRelay,
  ): Promise<string | undefined> => {
    const { chatId } = run;
    // The turn's hops on the execution path, under the gated start's run id (`hostWorkflow.ts` measures the gate's own).
    const sink = ports.workflow?.(chatId);
    const ownerRunId = run.child?.lineage.ownerRunId;
    const scope: WorkflowScope = {
      ...(run.runId ? { runId: run.runId } : {}), entryPoint: HOST_ENTRY_POINT, step: 0, executor: localAgentExecutorLabel(agentId),
      ...(ownerRunId ? { parentRunId: String(ownerRunId) } : {}),
    };
    const turnStarted = Date.now();
    const failure = await turnOn(run, agentId, control, relay, sink, scope);
    recordWorkflowSpan(sink, { ...scope, operation: "acp_outcome" }, "outcome", turnStarted, control.signal.aborted ? "cancelled" : failure === undefined ? "completed" : "failed");
    return failure;
  };

  const turnOn = async (
    run: LocalAgentRunStart,
    agentId: string,
    control: RunEngineControl,
    relay: EngineRunRelay,
    sink: WorkflowSink | undefined,
    scope: WorkflowScope,
  ): Promise<string | undefined> => {
    const { chatId } = run;
    const { agent, definition } = await measureWorkflow(sink, { ...scope, operation: "acp_resolve" }, "surface", async () => ({
      agent: await ports.agents.resolve(agentId),
      definition: await ports.agents.definition(agentId),
    }));
    if (control.signal.aborted) return undefined;
    const label = definition?.label ?? agentId;
    if (!agent) {
      const detail = await ports.agents.unavailableDetail(agentId);
      return detail ? vscode.l10n.t("The {0} agent is not available: {1}", label, detail) : vscode.l10n.t("There is no local agent named {0}.", agentId);
    }
    const cwd = ports.cwd();
    if (!cwd) return vscode.l10n.t("Open a folder to run {0}.", label);

    const mapper = createRunUpdateMapper({
      text: control.text,
      trace: control.trace,
      toolFinished: (tool) => relay.broadcast({ type: "run.tool", chatId, name: tool.name, mutating: tool.mutating, remote: false, ok: tool.ok, label: tool.label, ...(tool.path ? { path: tool.path } : {}) }),
    });
    // Auto answers with no card; otherwise the chat's own approval card asks, and Stop (which declines it) cancels the request.
    const permissions: AcpPermissionHandler = async (request) => {
      // A read-only slice (review, plan, explore...) never changes files, Auto or not.
      if (run.child?.readOnly && changesFiles(request.toolCall)) return permissionResponseFor("skip", request.options);
      // A destructive command (the Brain gate's `pausesEvenInAuto`, one predicate) still asks in Auto.
      const destructive = argsPauseEvenInAuto(request.toolCall.rawInput);
      if (!destructive && auto.forRun(chatId, run.child?.lineage, run.autoApprove)) return autoApproveResponse(request.options);
      if (destructive) askingDestructive.add(chatId);
      try {
        const ok = await control.confirm({ name: request.toolCall.title ?? request.toolCall.toolCallId, args: request.toolCall.rawInput ?? {} });
        return permissionResponseFor(control.signal.aborted ? "cancelled" : ok ? "apply" : "skip", request.options);
      } finally {
        askingDestructive.delete(chatId);
      }
    };
    let sessionId: string | undefined;
    let failure: string | undefined;
    try {
      const prompt = promptBlocksFor(run.userTurn, run.turnContext, (n) => hostLog(`[local agent] ${n} picture(s) in chat ${chatId} were not sent to ${agentId}: not an inline image`));
      const write = (update: SessionUpdate): void => {
        ports.onUpdate?.(chatId, agentId, update);
        mapper.write(update);
      };
      const input = { prompt, sessionId: ports.sessions.get(chatId, agentId), signal: control.signal, permissions };
      const acpTurn = (turnInput: typeof input) =>
        measureWorkflow(sink, { ...scope, operation: "acp_turn" }, "work", () => ports.pool.runTurn(agentId, cwd, turnInput, write), undefined, control.signal);
      const result = await acpTurn(input);
      sessionId = result.sessionId;
      if (run.child && sessionId && result.stopReason === "end_turn" && !control.signal.aborted && !mapper.reply().trim()) {
        // Recover the report in the existing session without replaying the assigned work.
        const report = await acpTurn({ ...input, sessionId, prompt: [{ type: "text", text: REPORT_NOW_STEER }] });
        sessionId = report.sessionId;
      }
    } catch (error) {
      if (!control.signal.aborted) {
        hostLog(`[local agent] ${agentId} turn failed for chat ${chatId}: ${messageOf(error)}`);
        failure = localAgentFailureMessage(error, definition ?? { label, detectBin: agentId });
      }
    }
    mapper.flush();
    ports.onTurnEnd?.(chatId);
    if (sessionId) await remember(chatId, agentId, sessionId);
    if (failure === undefined) await measureWorkflow(sink, { ...scope, operation: "acp_save_reply" }, "settle", () => saveReply(run, mapper.reply(), control));
    return failure;
  };

  /** Keep the chat's agent session for its next turn; a store that cannot write costs the continuity, and is reported. */
  const remember = async (chatId: number, agentId: string, sessionId: string): Promise<void> => {
    try {
      await ports.sessions.set(chatId, agentId, sessionId);
    } catch (error) {
      hostLog(`[local agent] the ${agentId} session of chat ${chatId} was not stored: ${messageOf(error)}`);
    }
  };

  /**
   * The reply, saved to the chat (a stopped one marked so, as a Brain run marks it) and spliced into the live transcript.
   * A sub-agent's run key is no chat: its reply is saved to its owner's chat (`savedChatOf`), attributed to the child as a
   * Brain child's rows are, and its appended row is what the owner's report reads.
   */
  const saveReply = async (run: LocalAgentRunStart, reply: string, control: RunEngineControl): Promise<void> => {
    const content = reply.trim();
    if (!content) return;
    const lineage = run.child?.lineage;
    const meta: Record<string, unknown> = {
      ...(control.signal.aborted ? (JSON.parse(stoppedTurnMetadata({})) as Record<string, unknown>) : {}),
      ...(lineage
        ? {
            [AUTHORED_BY_META_KEY]: { kind: "agent", ref: lineage.agent.ref, name: lineage.agent.name },
            [SUBAGENT_OF_META_KEY]: { handle: lineage.handle, owner: lineage.ownerName, label: lineage.label },
          }
        : {}),
    };
    const metadata = Object.keys(meta).length ? { metadata: JSON.stringify(meta) } : {};
    const [row] = await ports.persistence.sendMessages(savedChatOf(run.chatId, lineage), [{ role: "assistant", content, ...metadata }]);
    if (row) control.append(row);
    ports.onChatsChanged?.();
  };

  return {
    start,
    owns: (chatId) => live.has(chatId),
    steer(chatId, text) {
      if (!live.has(chatId) || !text.trim()) return;
      const waiting = queued.get(chatId);
      queued.set(chatId, waiting === undefined ? text : `${waiting}\n\n${text}`);
    },
    stop(chatId) {
      if (!live.has(chatId)) return false;
      ports.store.stop(chatId);
      return true;
    },
    confirm(chatId, ok) {
      if (!live.has(chatId)) return false;
      ports.store.confirm(chatId, ok);
      return true;
    },
    setAutoApprove(chatId, on) {
      if (!live.has(chatId)) return false;
      auto.set(chatId, on);
      // Flipping Auto on answers the approval the run is paused on, the shortcut a Brain run's switch takes - except a destructive command, which keeps asking.
      if (on && !askingDestructive.has(chatId)) ports.store.confirm(chatId, true);
      return true;
    },
  };
}
