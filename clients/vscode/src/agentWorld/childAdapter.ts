import type { ProtocolBody } from "@builderforce/agent-world";
import { clipText } from "@builderforce/spend-contract";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
import type { ChildView } from "../child/childRuns";
import type { AgentWorldHub } from "./agentWorldHub";
import { runAgentId } from "./agentIds";

/**
 * Adapter: a chat's live sub-agents (the run host relays `run.children`, the whole list each time) -> Protocol v1. A child
 * that appears joins under its owner; one that is no longer listed leaves. Its own activity (status, tools, asks) arrives
 * as its run's `run.sync` / `run.tool`, which `runHostAdapter.ts` maps under the same agent id.
 */

/** Pure: the events for a chat's new child list, given the child agents already known in that chat. */
export function mapChildList(children: readonly ChildView[], known: ReadonlySet<string>): { bodies: ProtocolBody[]; ids: Set<string> } {
  const bodies: ProtocolBody[] = [];
  const ids = new Set<string>();
  for (const child of children) {
    const agentId = runAgentId(child.key);
    ids.add(agentId);
    if (known.has(agentId)) continue;
    bodies.push({ type: "agent.joined", agentId, role: "child", name: child.name, parentId: runAgentId(child.ownerKey), source: "child" });
    if (child.label) bodies.push({ type: "agent.status", agentId, task: clipText(child.label) });
  }
  for (const agentId of known) if (!ids.has(agentId)) bodies.push({ type: "agent.left", agentId, reason: "finished" });
  return { bodies, ids };
}

/** The thin half: feeds the hub from `run.children` messages. */
export function createChildAdapter(hub: AgentWorldHub): { handle(message: RunHostMessage): void } {
  const byChat = new Map<number, Set<string>>();
  return {
    handle(message) {
      if (message.type !== "run.children") return;
      const { bodies, ids } = mapChildList(message.children, byChat.get(message.chatId) ?? new Set());
      if (ids.size === 0) byChat.delete(message.chatId);
      else byChat.set(message.chatId, ids);
      hub.emit(bodies);
    },
  };
}
