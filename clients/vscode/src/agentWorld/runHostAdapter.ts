import type { ProtocolBody } from "@builderforce/agent-world";
import { clipText } from "@builderforce/spend-contract";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
import type { AgentWorldHub } from "./agentWorldHub";
import { runAgentId } from "./agentIds";

/**
 * Adapter: the run host's `RunHostMessage` relay -> Protocol v1. A run's `run.sync` says whether it runs, what it is paused
 * on and what it said; `run.tool` is one finished tool call (a mutating one with the file path the run host already
 * extracted, `brain/runToolCalls.ts`); `run.settled` and `run.failed` end it. A sub-agent's list (`run.children`) is
 * `childAdapter.ts`'s. Every other message says nothing about activity.
 */

/** What the adapter remembers of one run between messages. */
export interface RunTrack {
  phase: "thinking" | "executing";
  running: boolean;
  asked: boolean;
}

export interface RunHostMapping {
  bodies: ProtocolBody[];
  /** The run's track after this message; undefined when the run ended (forget it). */
  track: RunTrack | undefined;
  /** The agent the run belonged to, when this message ended it (its claim is released). */
  ended?: string;
}

const NONE: RunHostMapping = { bodies: [], track: undefined };

const joinOf = (runKey: number): ProtocolBody => ({ type: "agent.joined", agentId: runAgentId(runKey), role: runKey > 0 ? "chat" : "child", source: runKey > 0 ? "chat" : "child" });

/** The last assistant words an `appended` delta carries (a message's content is text for a plain reply). */
function lastAssistantText(appended: readonly unknown[]): string | undefined {
  for (let i = appended.length - 1; i >= 0; i -= 1) {
    const message = appended[i] as { role?: unknown; content?: unknown } | undefined;
    if (message?.role === "assistant" && typeof message.content === "string" && message.content.trim() !== "") return message.content;
  }
  return undefined;
}

/** Pure: what one relay message means, given the run's track (`undefined` for a run not seen yet) and the agents a richer source reports. */
export function mapRunHostMessage(message: RunHostMessage, previous: RunTrack | undefined, claimed: ReadonlySet<string>): RunHostMapping {
  switch (message.type) {
    case "run.sync": {
      const key = message.chatId;
      const agentId = runAgentId(key);
      const bodies: ProtocolBody[] = previous ? [] : [joinOf(key)];
      const { running, pendingConfirm } = message.snapshot;
      let phase = previous?.phase ?? "thinking";
      if (running && !previous?.running) {
        phase = "thinking";
        bodies.push({ type: "agent.status", agentId, state: "thinking", newRun: true });
      } else if (running && message.text !== "" && phase === "executing") {
        // New reply text after a tool: the model is thinking again.
        phase = "thinking";
        bodies.push({ type: "agent.status", agentId, state: "thinking" });
      }
      const asked = pendingConfirm !== null && pendingConfirm !== undefined;
      if (asked && !previous?.asked) {
        bodies.push({ type: "agent.waiting", agentId, askId: `${agentId}:confirm`, kind: "approval", question: clipText(pendingConfirm.name), options: [], tool: pendingConfirm.name });
      } else if (!asked && previous?.asked) {
        bodies.push({ type: "agent.answered", askId: `${agentId}:confirm` });
      }
      const said = lastAssistantText(message.snapshot.appended);
      if (said !== undefined) bodies.push({ type: "agent.said", agentId, text: said });
      return { bodies, track: { phase, running, asked } };
    }
    case "run.tool": {
      const key = message.chatId;
      const agentId = runAgentId(key);
      // A local ACP agent's own updates report its tools (with line ranges): its relay echo adds nothing.
      if (claimed.has(agentId)) return { bodies: [], track: previous };
      const bodies: ProtocolBody[] = previous ? [] : [joinOf(key)];
      // A tool frame for a run not seen (mounted mid-run, or the chat's next run after a settle) is that run's first activity.
      if (!previous) bodies.push({ type: "agent.status", agentId, state: "executing", newRun: true });
      else if (previous.phase !== "executing") bodies.push({ type: "agent.status", agentId, state: "executing" });
      bodies.push({ type: "agent.tool", agentId, tool: message.name, phase: "end", ok: message.ok, mutating: message.mutating, ...(message.label ? { label: message.label } : {}), ...(message.path ? { path: message.path } : {}) });
      if (message.mutating && message.ok && message.path?.trim()) bodies.push({ type: "file.changed", agentId, path: message.path, tool: message.name, change: "edit" });
      return { bodies, track: { phase: "executing", running: previous?.running ?? true, asked: previous?.asked ?? false } };
    }
    case "run.settled":
    case "run.failed": {
      if (!previous) return NONE;
      const agentId = runAgentId(message.chatId);
      const failed = message.type === "run.failed";
      return {
        bodies: [{ type: "agent.status", agentId, state: failed ? "failed" : "idle", settled: true, ...(failed ? { output: clipText(message.error) } : {}) }, ...(previous.asked ? [{ type: "agent.answered" as const, askId: `${agentId}:confirm` }] : [])],
        track: undefined,
        ended: agentId,
      };
    }
    default:
      return { bodies: [], track: previous };
  }
}

/** The thin half: feeds the hub from the run host's relay messages (`installAgentWorld` attaches one sink to the host and hands each message to every adapter). */
export function createRunHostAdapter(hub: AgentWorldHub): { handle(message: RunHostMessage): void } {
  const tracks = new Map<number, RunTrack>();
  return {
    handle(message) {
      if (!("chatId" in message) || typeof message.chatId !== "number") return;
      const result = mapRunHostMessage(message, tracks.get(message.chatId), hub.claims);
      if (result.track) tracks.set(message.chatId, result.track);
      else tracks.delete(message.chatId);
      if (result.ended) hub.claims.delete(result.ended);
      hub.emit(result.bodies);
    },
  };
}
