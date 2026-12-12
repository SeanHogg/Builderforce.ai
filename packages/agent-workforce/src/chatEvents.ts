/**
 * WHICH WORKFORCE EVENTS ARE CHAT MESSAGES — the one reading of an agent's event stream as rows of the canvas Chat.
 *
 * The workforce talks on its own bus (`events.ts`); the person reads the canvas timeline. An assignment an agent took on,
 * the report it settled with, an approval it asks for and a failure are what a person would expect to hear from a teammate,
 * so each becomes ONE chat entry authored by the agent (`manifest:<id>`, the projection key every surface reads the agent
 * by). Everything else (kernel steps, spend, checkpoints, bus messages between agents) stays in the Agent World's feed.
 *
 * Every entry carries a stable id derived from the event (`workforceId`, `seq`, `ts`), so a replayed or doubly-heard
 * event lands on the same timeline row (the timeline dedupes by `clientMessageId`) instead of a second one.
 *
 * Pure: no React, no text, no host. The web canvas (`useWorkforceChat`) and the cloud container's chat publisher both read
 * the stream through it; the binder words each entry in the person's language.
 */
import type { WorkforceEvent } from "./events.js";
import type { GrantDecision } from "./grants.js";

/** The key a manifest agent is read by on every surface (board, room, chat): `manifest:<id>`. */
export const MANIFEST_AGENT_REF_PREFIX = "manifest:";
export const manifestAgentRef = (agentId: string): string => `${MANIFEST_AGENT_REF_PREFIX}${agentId}`;
export const isManifestAgentRef = (ref: string | null | undefined): ref is string => typeof ref === "string" && ref.startsWith(MANIFEST_AGENT_REF_PREFIX);
/** The agent id behind a `manifest:<id>` ref, or null. */
export const manifestAgentIdOf = (ref: string | null | undefined): string | null => (isManifestAgentRef(ref) ? ref.slice(MANIFEST_AGENT_REF_PREFIX.length) || null : null);

export type WorkforceChatEntry =
  | { id: string; kind: "assignment"; agentId: string; task: string }
  | { id: string; kind: "report"; agentId: string; output: string }
  | { id: string; kind: "approval"; agentId: string; tool: string; summary: string }
  | { id: string; kind: "failure"; agentId: string; reason: string }
  /** The team's grant review (AVR-16): waiting for a person, active, or refused. Not an agent's own words. */
  | { id: string; kind: "grants"; state: GrantDecision | "active" };

/** The stable timeline id of an event: unique across launches of the same workforce (`seq` restarts on a fresh launch, `ts` does not repeat with it). */
export const workforceChatEventId = (event: Pick<WorkforceEvent, "workforceId" | "seq" | "ts">): string =>
  `workforce:${event.workforceId ?? "local"}:${event.seq}:${event.ts}`;

/** The chat entry an event is, or null when it is not a message a person reads in Chat. */
export function workforceChatEntry(event: WorkforceEvent): WorkforceChatEntry | null {
  const id = workforceChatEventId(event);
  switch (event.type) {
    case "task.assigned":
      return { id, kind: "assignment", agentId: event.agentId, task: event.task };
    case "run.settled": {
      if (event.outcome === "finished") {
        const output = event.output?.trim();
        return output ? { id, kind: "report", agentId: event.agentId, output } : null;
      }
      return event.outcome === "failed" ? { id, kind: "failure", agentId: event.agentId, reason: event.error?.trim() || "failed" } : null;
    }
    case "approval.requested":
      return { id, kind: "approval", agentId: event.agentId, tool: event.tool, summary: event.summary };
    default:
      return null;
  }
}

/**
 * The grant review's entry for a decision. The id is per workforce and state, so each step of one review is said once
 * (a re-bound chat does not repeat "waiting for your review").
 */
export function workforceGrantsEntry(workforceKey: string, state: GrantDecision | "active"): WorkforceChatEntry {
  return { id: `workforce:${workforceKey}:grants:${state}`, kind: "grants", state };
}
