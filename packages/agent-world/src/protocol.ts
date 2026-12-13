/**
 * Agent World Protocol v1: the ONE vocabulary every source of agent activity speaks (a chat run, a local ACP agent, a
 * sub-agent, an approval, a workforce, a Claude Code hook). Sources are mapped onto it by pure adapters; the one reducer
 * (`reduceAgents.ts`) folds it. Plain JSON, paths and ranges only: an event never carries file contents or a secret.
 *
 * Pure: types and two tiny guards, no DOM, no I/O.
 */
import type { AgentRunState } from "./runState.js";

export const PROTOCOL_VERSION = 1 as const;

/** Where an agent comes from: which adapter reported it. */
export type AgentSource = "chat" | "acp" | "child" | "workforce" | "hook";

/** What an ask wants: a yes/no on a paused tool call, or an answer to a question the agent put. */
export type AskKind = "approval" | "question";

/** A line range in a file (1-based, inclusive). */
export interface LineRange {
  start: number;
  end: number;
}

/** The events themselves, without the envelope a stream adds. */
export type ProtocolBody =
  | { type: "agent.joined"; agentId: string; role: string; name?: string; parentId?: string; department?: string; lead?: boolean; executive?: boolean; source: AgentSource }
  /** A tool call. `phase: "start"` while it runs, `"end"` when it finished (`ok`). `path`/`range` name the file it read or wrote. */
  | { type: "agent.tool"; agentId: string; tool: string; phase: "start" | "end"; label?: string; ok?: boolean; mutating?: boolean; path?: string; range?: LineRange }
  /**
   * What the agent is doing. `state` absent: the state stays (a model call's tokens say nothing about it). `newRun`: a task
   * began (counts a run). `settled`: the run ended (clears the task; a pending ask no longer holds the agent as waiting).
   */
  | { type: "agent.status"; agentId: string; state?: AgentRunState; task?: string; output?: string; newRun?: true; settled?: true; tokens?: number; pricedMc?: number }
  | { type: "agent.said"; agentId: string; text: string }
  /** A message on the bus between agents; `to` is who it woke. */
  | { type: "agent.message"; from: string; to: string[]; event: string; summary: string }
  /** The agent is blocked on a person: an approval of a tool call, or a question with optional choices. */
  | { type: "agent.waiting"; agentId: string; askId: string; kind: AskKind; question: string; options: string[]; tool?: string }
  /** A question was answered (`answer` is the choice or the text). */
  | { type: "agent.answered"; askId: string; answer?: string }
  /** An approval was resolved. */
  | { type: "agent.approved"; askId: string; approved: boolean; by: "person" | "timeout" | "stopped" | "policy" }
  | { type: "agent.left"; agentId: string; reason?: string }
  /** A file an agent wrote. `tool` is the call that wrote it (the "Written by" line). */
  | { type: "file.changed"; agentId: string; path: string; tool?: string; change?: "edit" | "delete" | "move"; range?: LineRange }
  | { type: "user.said"; text: string }
  | { type: "budget.updated"; spentMc: number; capMc?: number; estimated?: true; monthSpentMc?: number; monthCapMc?: number; stopped?: true };

export type ProtocolType = ProtocolBody["type"];

/** What a stream stamps on every event. `seq` is monotonic per `stream`; order by `(stream, seq)`, never by `ts`. */
export interface ProtocolEnvelope {
  v: typeof PROTOCOL_VERSION;
  seq: number;
  ts: number;
  stream?: string;
}

export type ProtocolEvent = ProtocolBody & ProtocolEnvelope;

/** Whether a value is a Protocol v1 event (a `WorkforceEvent` never carries `v`, which is how the one reducer tells them apart). */
export function isProtocolEvent(value: { type: string; v?: unknown }): value is ProtocolEvent {
  return value.v === PROTOCOL_VERSION;
}
