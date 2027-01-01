/**
 * The Protocol v1 fold: ONE function that applies one event body to the world, for chat agents and workforce agents
 * alike (a workforce's events arrive mapped by `mapWorkforce.ts`). `state.ts` owns the order guard (`seq` per stream)
 * and the workforce-only facts (sources, knowledge, budget stops); everything about agents, asks, said lines, files and
 * the running budget is here. An agent blocked on a person raises ONE pending ask (`agent.waiting`); `answerAsk` resolves
 * it whether the answer was an approval (`agent.approved`) or a question's answer (`agent.answered`), so a workforce's
 * approval and a chat's tool confirmation are the same record.
 *
 * Pure: no DOM, no I/O. Returns a new state and leaves the old one as it was.
 */
import type { ProtocolBody } from "./protocol.js";
import { newAgent, tail, withAgent, WORLD_LIMITS, type WorldApproval, type WorldAsk, type WorldState } from "./worldModel.js";
import { workForTool, type WorldAgent } from "./activityModel.js";
import { agentColourSlot } from "./agentIdentity.js";
import { foldPause } from "./agentPause.js";
import { clipText } from "@builderforce/spend-contract";
import { isDependencyOrBuildPath } from "@builderforce/code/walk";

/** What an event's envelope gives the fold: where it sits in its stream, and when. */
export interface FoldStamp {
  seq: number;
  ts: number;
}

type Budget = Extract<ProtocolBody, { type: "budget.updated" }>;
type Waiting = Extract<ProtocolBody, { type: "agent.waiting" }>;

/** The office view's approval for an ask of kind `approval`. */
const asApproval = (ask: WorldAsk): WorldApproval => ({ id: ask.id, agentId: ask.agentId, tool: ask.tool ?? "", summary: ask.question, ts: ask.ts });

/** Replace the asks. The ONLY writer of `asks` and `approvals`, so the projection never disagrees with its source. */
export function withAsks(state: WorldState, asks: WorldAsk[]): WorldState {
  return { ...state, asks, approvals: asks.filter((ask) => ask.kind === "approval").map(asApproval) };
}

/** The agent is blocked on a person: record the ask and hold the agent as waiting. */
export function raiseAsk(state: WorldState, event: Waiting, ts: number): WorldState {
  const ask: WorldAsk = { ...("seq" in event && typeof event.seq === "number" ? { openedSeq: event.seq } : {}), id: event.askId, agentId: event.agentId, kind: event.kind, question: event.question, options: event.options, ...(event.tool ? { tool: event.tool } : {}), ...(event.objects ? { objects: event.objects } : {}), ts };
  // An ask raised again (the modal's copy of the tool's own) updates in place: position and the first non-empty question stay.
  const index = state.asks.findIndex((existing) => existing.id === ask.id);
  const asks = index < 0
    ? [...state.asks, ask]
    : state.asks.map((existing, i) => (i === index ? { ...ask, question: existing.question || ask.question, ...(existing.tool && !ask.tool ? { tool: existing.tool } : {}) } : existing));
  // An ask that names where the paused call works stands the agent there while it waits (an approval at the terminal, M:1356).
  return withAgent(withAsks(state, asks), event.agentId, (agent) => ({ ...(event.place ? focusedOn(agent, event.place) : agent), state: "waiting" }));
}

/** The agent standing at `focus` (a world place or a file), or at none: the ONE writer of `focus`, which drops it when absent. */
function focusedOn(agent: WorldAgent, focus: string | undefined): WorldAgent {
  const next: WorldAgent = { ...agent };
  delete next.focus;
  delete next.objects;
  if (focus) next.focus = focus;
  return next;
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
        const fill = { ...(event.name && !known.name ? { name: event.name } : {}), ...(event.parentId && !known.parentId ? { parentId: event.parentId } : {}), ...(event.crew && !known.crew ? { crew: true } : {}) };
        // Whom a run works as is its latest word: the chat's next run may be another agent's, or nobody's.
        const recast = event.agentRef !== undefined && (event.agentRef ?? undefined) !== known.agentRef;
        if (Object.keys(fill).length === 0 && !recast) return state;
        return withAgent(state, known.id, ({ agentRef, ...agent }) => {
          const ref = recast ? event.agentRef : agentRef;
          return { ...agent, ...fill, ...(ref ? { agentRef: ref } : {}) };
        });
      }
      const agent = {
        ...newAgent(event.agentId, event.role, event.department),
        ...(event.name ? { name: event.name } : {}),
        ...(event.parentId ? { parentId: event.parentId } : {}),
        ...(event.crew ? { crew: true } : {}),
        ...(event.agentRef ? { agentRef: event.agentRef } : {}),
        source: event.source,
        colorIndex: agentColourSlot({ id: event.agentId, agentRef: event.agentRef }),
      };
      return { ...state, agents: [...state.agents, agent] };
    }
    case "agent.left": {
      // An agent that leaves while held ends its paused span there (an open span would run to the head forever).
      const pauses = state.pauses && foldPause(state.pauses, event.agentId, false, stamp.ts);
      return { ...state, agents: state.agents.filter((agent) => agent.id !== event.agentId), ...(pauses && pauses !== state.pauses ? { pauses } : {}) };
    }
    case "agent.status": {
      // A new run starts that agent's authorship afresh; a finished run's files stay until then (what the person reads next).
      let base = event.newRun ? { ...state, files: state.files.filter((file) => file.agentId !== event.agentId) } : state;
      // A Pause holds the agent until Resume; a run that settles or a new one is never held. Each held span is kept for the timeline.
      const known = state.agents.find((agent) => agent.id === event.agentId);
      const paused = event.settled || event.newRun ? false : event.paused ?? known?.paused === true;
      if (known && paused !== (known.paused === true)) base = { ...base, pauses: foldPause(base.pauses, event.agentId, paused, stamp.ts) };
      return withAgent(base, event.agentId, (agent) => {
        const next = event.state ?? agent.state;
        // A run waiting on a person stays waiting until the person answers, whatever its stream says meanwhile (a run's end and a new task are not that stream).
        const held = !event.settled && !event.newRun && isAsked(state, agent.id);
        // A status that names a state (or settles the run) clears the focus, file or place (M:1324: `a.focus = null`). A status
        // with no state (a model call's tokens, a task line) is not one the mockup has; a waiting agent stays where its ask is.
        const leaves = !held && (event.state !== undefined || event.settled === true);
        return {
          ...(leaves ? focusedOn(agent, undefined) : agent),
          state: held ? "waiting" : next,
          ...(event.newRun ? { runs: agent.runs + 1 } : {}),
          ...(event.settled ? { task: undefined } : event.task !== undefined ? { task: event.task } : {}),
          // A new or settled run, or one that stopped working, has no work in hand.
          ...(event.settled || event.newRun || next === "idle" || next === "failed" ? { work: undefined } : {}),
          ...(event.output ? { output: event.output } : {}),
          tokens: agent.tokens + (event.tokens ?? 0),
          spentMc: agent.spentMc + (event.pricedMc ?? 0),
          // Only an agent that was ever held carries the flag (an existing agent record is unchanged by this field otherwise).
          ...(paused ? { paused: true } : agent.paused !== undefined ? { paused: false } : {}),
        };
      });
    }
    case "agent.tool": {
      // Every call sets the focus (M:1325-1329): the place it works at, else its path, else none. Dependency or build churn
      // (a path under node_modules / dist) is not a move at all: the focus stays as it was.
      const churn = !event.place && !!event.path && isDependencyOrBuildPath(event.path);
      const moved = (agent: WorldAgent) => (churn ? agent : focusedOn(agent, event.place || event.path));
      return withAgent(state, event.agentId, (agent) => ({ ...moved(agent), tool: event.tool, work: workForTool(event.tool), ...(event.objects ? { objects: event.objects } : {}) }));
    }
    case "agent.said":
      return withAgent({ ...state, said: tail([...state.said, { ...stamp, from: event.agentId, text: clipText(event.text) }], WORLD_LIMITS.said) }, event.agentId, (agent) => ({ ...agent, said: clipText(event.text), saidAt: stamp.ts }));
    case "file.changed": {
      // Dependency / build churn (`npm install` under node_modules, a build's dist/) is neither listed nor focused.
      if (isDependencyOrBuildPath(event.path)) return state;
      const change = { ...stamp, agentId: event.agentId, path: event.path, ...(event.tool ? { tool: event.tool } : {}), ...(event.change ? { change: event.change } : {}), ...(event.range ? { range: event.range } : {}) };
      // The file the agent's own call wrote does not move it off where that call stood it (a build's kiosk): the mockup's
      // `file.changed` moves no one. A change with no call of the agent's behind it (a commit's replay) stands it at the file.
      const sameCall = (agent: WorldAgent) => !!event.tool && event.tool === agent.tool && !!agent.focus;
      return withAgent({ ...state, files: tail([...state.files, change], WORLD_LIMITS.files) }, event.agentId,
        (agent) => ({ ...(sameCall(agent) ? agent : focusedOn(agent, event.path)), edits: (agent.edits ?? 0) + 1 }));
    }
    case "agent.message":
      return withAgent({ ...state, messages: tail([...state.messages, { ...stamp, from: event.from, to: event.to, event: event.event, summary: event.summary }], WORLD_LIMITS.messages) },
        event.from, (agent) => ({ ...agent, sent: (agent.sent ?? 0) + 1, sentTo: event.to }));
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
