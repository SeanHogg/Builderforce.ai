/**
 * Agent World Protocol v1: the ONE vocabulary every source of agent activity speaks (a chat run, a local ACP agent, a
 * sub-agent, an approval, a workforce). The host's sources map onto it, the one reducer (`reduceAgents.ts`) folds it. Plain
 * JSON, paths and ranges only: an event never carries file contents or a secret. Pure: types and one guard.
 */
import type { AgentRunState } from "./activityModel.js";

export const PROTOCOL_VERSION = 1 as const;

/** Where an agent comes from: which source reported it. `roster`: the workspace has it, and nothing else here speaks of it (`rosterLeads.ts`). */
export type AgentSource = "chat" | "acp" | "child" | "workforce" | "roster";

/** What an ask wants: a yes/no on a paused tool call, or an answer to a question the agent put. */
export type AskKind = "approval" | "question";

/** A line range in a file (1-based, inclusive). */
export interface LineRange {
  start: number;
  end: number;
}

/**
 * The delegated roles whose agents are a review's crew (`DELEGATION_DELIVERY_ROLES` review / verify, `@builderforce/agent-tools`):
 * they walk in through the city gate (the design's `crew`, M:2558, M:3658). ONE rule every host reads when it reports a join.
 */
export const REVIEW_CREW_ROLES: ReadonlySet<string> = new Set(["review", "verify"]);

/** Whether an agent delegated a slice of `role` is one of a review's crew. An unknown or absent role is not. */
export function isReviewCrewRole(role: string | undefined): boolean {
  return role !== undefined && REVIEW_CREW_ROLES.has(role);
}

/** The events themselves, without the envelope a stream adds. */
export type ProtocolBody =
  /**
   * `crew`: one of a review's crew (`isReviewCrewRole`), which walks in through the city gate (M:2558). `agentRef`: the workspace's
   * own id of the agent a run works as; null when it works as none, absent when this source does not know.
   */
  | { type: "agent.joined"; agentId: string; role: string; name?: string; parentId?: string; department?: string; source: AgentSource; crew?: true; agentRef?: string | null }
  /**
   * A tool call. `phase: "start"` while it runs, `"end"` when it finished (`ok`). `path` names the file it read or wrote;
   * `place` names the world place it works at (a build's kiosk, the terminal: mockup M:1325-1329) and wins over `path`. `objects`:
   * the board objects its arguments name, from a source that does not know the board's places (`placeCalls.ts`).
   */
  | { type: "agent.tool"; agentId: string; tool: string; phase: "start" | "end"; label?: string; ok?: boolean; mutating?: boolean; path?: string; place?: string; objects?: string[] }
  /**
   * What the agent is doing. `state` absent: the state stays (a model call's tokens say nothing about it). `newRun`: a task
   * began (counts a run). `settled`: the run ended (clears the task; a pending ask no longer holds the agent as waiting).
   * `paused`: the run is held at a step boundary by a Pause (true) or was let go on (false); absent, it stays as it was.
   */
  | { type: "agent.status"; agentId: string; state?: AgentRunState; task?: string; output?: string; newRun?: true; settled?: true; tokens?: number; pricedMc?: number; paused?: boolean }
  | { type: "agent.said"; agentId: string; text: string }
  /** A message on the bus between agents; `to` is who it woke. */
  | { type: "agent.message"; from: string; to: string[]; event: string; summary: string }
  /**
   * The agent is blocked on a person: an approval of a tool call, or a question with optional choices. `place`: where the
   * paused call would work (an approval waits at the terminal, mockup M:1356); the agent stands there while it waits. `objects`: as
   * on `agent.tool`, those the paused call names.
   */
  | { type: "agent.waiting"; agentId: string; askId: string; kind: AskKind; question: string; options: string[]; tool?: string; place?: string; objects?: string[] }
  /** An ask was answered. */
  | { type: "agent.answered"; askId: string }
  /** An approval was resolved. */
  | { type: "agent.approved"; askId: string; approved: boolean; by: "person" | "timeout" | "stopped" | "policy" }
  | { type: "agent.left"; agentId: string; reason?: string }
  /** A file an agent wrote. `tool` is the call that wrote it (the "Written by" line). */
  | { type: "file.changed"; agentId: string; path: string; tool?: string; change?: "edit" | "delete" | "move"; range?: LineRange }
  | { type: "budget.updated"; spentMc: number; capMc?: number; estimated?: true; monthSpentMc?: number; monthCapMc?: number; stopped?: true };

/** What a stream stamps on every event. `seq` is monotonic per `stream`; order by `(stream, seq)`, never by `ts`. */
export type ProtocolEvent = ProtocolBody & { v: typeof PROTOCOL_VERSION; seq: number; ts: number; stream?: string };

/** Whether a value is a Protocol v1 event (a `WorkforceEvent` never carries `v`, which is how the one reducer tells them apart). */
export function isProtocolEvent(value: { type: string; v?: unknown }): value is ProtocolEvent {
  return value.v === PROTOCOL_VERSION;
}
