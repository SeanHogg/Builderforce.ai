import type { ProtocolBody } from "@builderforce/agent-world";
import { clipText } from "@builderforce/spend-contract";
import { observeToolCallPrompts, type ToolCallPromptEvent } from "../chat/toolCallPromptEvents";
import type { AgentWorldHub } from "./agentWorldHub";
import { NATIVE_AGENT_ID, namedAgentId, runAgentId } from "./agentIds";

/**
 * Adapter: the native view's approval modal (`confirmToolCall`) -> Protocol v1. A prompt becomes an `approval` ask of the
 * agent it is about (a named sub-agent, else the native turn); the person's answer resolves it. (A webview chat's own
 * pause is read off its run snapshot by `runHostAdapter.ts`, under the same ask model.)
 */

/** Pure: what one prompt event means. The ask carries its own agent, so the answer needs only the ask's id. */
export function mapToolCallPrompt(event: ToolCallPromptEvent): ProtocolBody[] {
  if (event.phase === "answered") {
    return [{ type: "agent.approved", askId: event.askId, approved: event.decision === "apply", by: "person" }];
  }
  // A prompt about a run's paused call is that run's agent (its cell reports the same ask under the same id); else a named sub-agent, else the native turn.
  const keyed = event.runKey !== undefined;
  const agentId = keyed ? runAgentId(event.runKey!) : event.agentName ? namedAgentId(event.agentName) : NATIVE_AGENT_ID;
  const child = keyed ? event.runKey! <= 0 : event.agentName !== undefined;
  return [
    { type: "agent.joined", agentId, role: child ? "child" : "chat", ...(event.agentName ? { name: event.agentName } : {}), source: child ? "child" : "chat" },
    { type: "agent.waiting", agentId, askId: event.askId, kind: "approval", question: clipText(event.label), options: [] },
  ];
}

/** The thin half: feeds the hub from every prompt. Returns the unsubscribe. */
export function attachApprovals(hub: AgentWorldHub): () => void {
  return observeToolCallPrompts((event) => hub.emit(mapToolCallPrompt(event)));
}
