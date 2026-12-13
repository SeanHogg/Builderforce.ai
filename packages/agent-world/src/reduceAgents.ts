/**
 * The Protocol v1 fold: ONE function that applies one event body to the world, for chat agents and workforce agents
 * alike (a workforce's events arrive mapped by `mapWorkforce.ts`). `state.ts` owns the order guard (`seq` per stream)
 * and the workforce-only facts (sources, knowledge, budget stops); everything about agents, asks, said lines, files and
 * the running budget is here.
 *
 * Pure: no DOM, no I/O. Returns a new state and leaves the old one as it was.
 */
import type { ProtocolBody } from "./protocol.js";
import { answerAsk, isAsked, raiseAsk } from "./reduceAsks.js";
import { newAgent, tail, withAgent, WORLD_LIMITS, type WorldState } from "./worldModel.js";
import { clipText } from "@builderforce/spend-contract";

/** What an event's envelope gives the fold: where it sits in its stream, and when. */
export interface FoldStamp {
  seq: number;
  ts: number;
}

type Budget = Extract<ProtocolBody, { type: "budget.updated" }>;

/** Does this update show the bucket of the cap that stopped the workforce back under its cap? (The day's header figures, or the month's.) */
function underStoppedCap(cap: "day" | "month", event: Budget): boolean {
  return cap === "month"
    ? event.monthCapMc !== undefined && (event.monthSpentMc ?? 0) < event.monthCapMc
    : event.capMc !== undefined && event.spentMc < event.capMc;
}

/** Fold one Protocol v1 event body in. */
export function foldProtocol(state: WorldState, event: ProtocolBody, stamp: FoldStamp): WorldState {
  switch (event.type) {
    case "agent.joined": {
      const known = state.agents.find((agent) => agent.id === event.agentId);
      if (known) {
        // Another source may have named the agent first (a run's sync before its owner's child list): fill what is still blank, change nothing else.
        const fill = { ...(event.name && !known.name ? { name: event.name } : {}), ...(event.parentId && !known.parentId ? { parentId: event.parentId } : {}) };
        return Object.keys(fill).length === 0 ? state : withAgent(state, known.id, (agent) => ({ ...agent, ...fill }));
      }
      const agent = {
        ...newAgent(event.agentId, event.role, event.department),
        lead: event.lead === true,
        executive: event.executive === true,
        ...(event.name ? { name: event.name } : {}),
        ...(event.parentId ? { parentId: event.parentId } : {}),
        source: event.source,
      };
      return { ...state, agents: [...state.agents, agent] };
    }
    case "agent.left":
      return { ...state, agents: state.agents.filter((agent) => agent.id !== event.agentId) };
    case "agent.status":
      // A new run starts that agent's authorship afresh; a finished run's files stay until then (what the person reads next).
      return withAgent(event.newRun ? { ...state, files: state.files.filter((file) => file.agentId !== event.agentId) } : state, event.agentId, (agent) => {
        const next = event.state ?? agent.state;
        // A run waiting on a person stays waiting until the person answers, whatever its stream says meanwhile (a run's end and a new task are not that stream).
        const held = !event.settled && !event.newRun && isAsked(state, agent.id);
        return {
          ...agent,
          state: held ? "waiting" : next,
          ...(event.newRun ? { runs: agent.runs + 1 } : {}),
          ...(event.settled ? { task: undefined } : event.task !== undefined ? { task: event.task } : {}),
          ...(event.output ? { output: event.output } : {}),
          tokens: agent.tokens + (event.tokens ?? 0),
          spentMc: agent.spentMc + (event.pricedMc ?? 0),
        };
      });
    case "agent.tool":
      return withAgent(state, event.agentId, (agent) => ({ ...agent, tool: event.tool, ...(event.path ? { focus: event.path } : {}) }));
    case "agent.said":
      return withAgent({ ...state, said: tail([...state.said, { ...stamp, from: event.agentId, text: clipText(event.text) }], WORLD_LIMITS.said) }, event.agentId, (agent) => ({ ...agent, said: clipText(event.text) }));
    case "user.said":
      return { ...state, said: tail([...state.said, { ...stamp, from: "user", text: clipText(event.text) }], WORLD_LIMITS.said) };
    case "file.changed": {
      const change = { ...stamp, agentId: event.agentId, path: event.path, ...(event.tool ? { tool: event.tool } : {}), ...(event.change ? { change: event.change } : {}), ...(event.range ? { range: event.range } : {}) };
      return withAgent({ ...state, files: tail([...state.files, change], WORLD_LIMITS.files) }, event.agentId, (agent) => ({ ...agent, focus: event.path }));
    }
    case "agent.message":
      return { ...state, messages: tail([...state.messages, { ...stamp, from: event.from, to: event.to, event: event.event, summary: event.summary }], WORLD_LIMITS.messages) };
    case "agent.waiting":
      return raiseAsk(state, event, stamp.ts);
    case "agent.answered":
    case "agent.approved":
      return answerAsk(state, event.askId);
    case "budget.updated":
      return {
        ...state,
        spentMc: event.spentMc,
        ...(event.capMc !== undefined ? { capMc: event.capMc } : {}),
        spentEstimated: event.estimated === true,
        // A stop is over when a later update shows THAT cap's bucket back under it (a new day or month), never on a settlement that landed after the stop.
        ...(state.budgetReached && event.stopped !== true && underStoppedCap(state.budgetCap, event) ? { budgetReached: false, budgetEstimated: false } : {}),
      };
    default:
      return state;
  }
}
