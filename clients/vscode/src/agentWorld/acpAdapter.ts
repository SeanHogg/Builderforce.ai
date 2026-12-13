import type { SessionUpdate, ToolKind } from "@agentclientprotocol/sdk";
import type { ProtocolBody } from "@builderforce/agent-world";
import { clipText } from "@builderforce/spend-contract";
import { writtenPathOf } from "../agents/acpRunMapping";
import { FINISHED } from "../acp/acpTurnMapping";
import type { AgentWorldHub } from "./agentWorldHub";
import { runAgentId } from "./agentIds";

/**
 * Adapter: a local ACP agent's `SessionUpdate`s (Claude Code, Codex, ...) -> Protocol v1. A tool call starts when it is
 * announced and ends when it finishes, a finished edit/delete/move names its file (`writtenPathOf`, the one rule for which
 * calls wrote a file) and the line it is at; thinking and a plan move the agent's status. Reply text is not copied (it is the
 * chat's own transcript; the run host's `run.sync` carries what the agent said). The agent is the chat the turn runs in.
 */

type Locations = ReadonlyArray<{ path?: string; line?: number | null }> | null | undefined;

interface OpenCall {
  title: string;
  kind: ToolKind | undefined;
  locations: Locations;
}

/** What the adapter remembers of one agent's turn between updates. */
export interface AcpTrack {
  open: Map<string, OpenCall>;
  thinking: boolean;
}

export const newAcpTrack = (): AcpTrack => ({ open: new Map(), thinking: false });

/** The line the write happened at, when the agent said one (a range of one line: ACP names a position, not a span). */
function rangeAt(locations: Locations, path: string): { start: number; end: number } | undefined {
  const line = (locations ?? []).find((location) => location?.path === path && typeof location.line === "number")?.line;
  return typeof line === "number" && line > 0 ? { start: line, end: line } : undefined;
}

function finishBodies(agentId: string, call: OpenCall, ok: boolean): ProtocolBody[] {
  const path = writtenPathOf(call.kind, call.locations);
  const bodies: ProtocolBody[] = [{ type: "agent.tool", agentId, tool: call.title, phase: "end", label: call.title, ok, mutating: path !== undefined, ...(path ? { path } : {}) }];
  if (path && ok) {
    const range = rangeAt(call.locations, path);
    bodies.push({ type: "file.changed", agentId, path, tool: call.title, change: call.kind === "delete" ? "delete" : call.kind === "move" ? "move" : "edit", ...(range ? { range } : {}) });
  }
  return bodies;
}

/** Pure: what one session update means for the agent running in `agentId`'s chat, updating `track` in place. */
export function mapAcpUpdate(agentId: string, update: SessionUpdate, track: AcpTrack): ProtocolBody[] {
  switch (update.sessionUpdate) {
    case "agent_thought_chunk":
      if (track.thinking) return [];
      track.thinking = true;
      return [{ type: "agent.status", agentId, state: "thinking" }];
    case "tool_call": {
      track.thinking = false;
      const call: OpenCall = { title: update.title, kind: update.kind, locations: update.locations };
      const start: ProtocolBody[] = [
        { type: "agent.status", agentId, state: "executing" },
        { type: "agent.tool", agentId, tool: call.title, phase: "start", label: call.title },
      ];
      if (update.status && FINISHED.has(update.status)) return [...start, ...finishBodies(agentId, call, update.status === "completed")];
      track.open.set(update.toolCallId, call);
      return start;
    }
    case "tool_call_update": {
      const call = track.open.get(update.toolCallId);
      if (!call) return [];
      if (update.title) call.title = update.title;
      if (update.kind) call.kind = update.kind;
      if (update.locations && update.locations.length > 0) call.locations = update.locations;
      if (!update.status || !FINISHED.has(update.status)) return [];
      track.open.delete(update.toolCallId);
      return finishBodies(agentId, call, update.status === "completed");
    }
    case "plan": {
      const current = update.entries.find((entry) => entry.status === "in_progress");
      return current ? [{ type: "agent.status", agentId, task: clipText(current.content) }] : [];
    }
    default:
      return [];
  }
}

/** The thin half: feeds the hub from the local-agent runner's session updates. */
export function createAcpAdapter(hub: AgentWorldHub): { update(chatId: number, localAgent: string, update: SessionUpdate): void; end(chatId: number): void } {
  const tracks = new Map<number, AcpTrack>();
  return {
    update(chatId, localAgent, update) {
      const agentId = runAgentId(chatId);
      let track = tracks.get(chatId);
      const bodies: ProtocolBody[] = [];
      if (!track) {
        track = newAcpTrack();
        tracks.set(chatId, track);
        // The run host's own tool echoes for this chat are now redundant (see `AgentWorldHub.claims`).
        hub.claims.add(agentId);
        bodies.push({ type: "agent.joined", agentId, role: "chat", name: localAgent, source: "acp" });
      }
      hub.emit([...bodies, ...mapAcpUpdate(agentId, update, track)]);
    },
    /** The turn ended: forget what was open (the run host's settle releases the claim). */
    end(chatId) {
      tracks.delete(chatId);
    },
  };
}
