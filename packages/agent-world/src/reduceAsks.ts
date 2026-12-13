/**
 * The ask model's fold: an agent blocked on a person raises ONE pending ask (`agent.waiting`); a single function
 * (`answerAsk`) resolves it, whether the answer was an approval (`agent.approved`) or a question's answer
 * (`agent.answered`). A workforce's approval and a chat's tool confirmation are the same record.
 *
 * Pure: no DOM, no I/O.
 */
import type { ProtocolBody } from "./protocol.js";
import { withAgent, type WorldApproval, type WorldAsk, type WorldState } from "./worldModel.js";

type Waiting = Extract<ProtocolBody, { type: "agent.waiting" }>;

/** The office view's approval for an ask of kind `approval`. */
const asApproval = (ask: WorldAsk): WorldApproval => ({ id: ask.id, agentId: ask.agentId, tool: ask.tool ?? "", summary: ask.question, ts: ask.ts });

/** Replace the asks. The ONLY writer of `asks` and `approvals`, so the projection never disagrees with its source. */
export function withAsks(state: WorldState, asks: WorldAsk[]): WorldState {
  return { ...state, asks, approvals: asks.filter((ask) => ask.kind === "approval").map(asApproval) };
}

/** The agent is blocked on a person: record the ask and hold the agent as waiting. */
export function raiseAsk(state: WorldState, event: Waiting, ts: number): WorldState {
  const ask: WorldAsk = { id: event.askId, agentId: event.agentId, kind: event.kind, question: event.question, options: event.options, ...(event.tool ? { tool: event.tool } : {}), ts };
  const next = withAsks(state, [...state.asks.filter((existing) => existing.id !== ask.id), ask]);
  return withAgent(next, event.agentId, (agent) => ({ ...agent, state: "waiting" }));
}

/**
 * Resolve an ask, by whatever answered it. The first answer wins: an ask already gone changes nothing (the chat and the
 * world may both answer). The agent is released to executing when nothing else holds it.
 */
export function answerAsk(state: WorldState, askId: string): WorldState {
  const resolved = state.asks.find((ask) => ask.id === askId);
  if (!resolved) return state;
  const next = withAsks(state, state.asks.filter((ask) => ask.id !== askId));
  if (next.asks.some((ask) => ask.agentId === resolved.agentId)) return next;
  return withAgent(next, resolved.agentId, (agent) => (agent.state === "waiting" ? { ...agent, state: "executing" } : agent));
}

/** Whether a person's answer is pending for the agent. */
export const isAsked = (state: Pick<WorldState, "asks">, agentId: string): boolean => state.asks.some((ask) => ask.agentId === agentId);
