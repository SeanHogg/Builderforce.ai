import type { AgentSource, AskKind } from './protocol.js';
import type { WorldPause } from './agentPause.js';

export type AgentRunState = "idle" | "thinking" | "executing" | "waiting" | "failed" | "recovering";

/** What a working agent is doing with its hands, from the tool it called last (the mockup's `stateFor`, M:1322). */
export type AgentWork = "reading" | "editing" | "running" | "thinking";

/** The state a figure shows: the run state, with a working run's work in place of `thinking` / `executing`. */
export type AgentLiveState = "idle" | "waiting" | "failed" | "paused" | AgentWork;

/** Slots in the agent palette (`--stage-agent-1` … `--stage-agent-7`, the mockup's PALETTE). */
export const AGENT_PALETTE_SIZE = 7;

const READING = /read|grep|glob|search|find|list|fetch|view|open/i;
const EDITING = /edit|write|patch|create|replace|insert|delete|rename|move/i;
const RUNNING = /bash|shell|exec|run|terminal|command|test|build|install/i;

/** The work a tool is: reading, editing or running; anything else is thinking. Editing wins over reading (`write_file` after `read_file`). */
export function workForTool(tool: string | undefined): AgentWork {
  if (!tool) return "thinking";
  if (EDITING.test(tool)) return "editing";
  if (RUNNING.test(tool)) return "running";
  if (READING.test(tool)) return "reading";
  return "thinking";
}

/** The state a figure shows for an agent. */
export function liveStateOf(agent: { state?: AgentRunState; work?: AgentWork; paused?: boolean }): AgentLiveState {
  // Held by a Pause: still, whatever it was doing (a waiting ask still outranks it: a person is needed first).
  if (agent.paused && agent.state !== "waiting") return "paused";
  switch (agent.state) {
    case "waiting":
    case "failed":
      return agent.state;
    case "thinking":
    case "executing":
    case "recovering":
      return agent.work ?? "thinking";
    default:
      return "idle";
  }
}

/**
 * An agent's palette slot: a hash of its id, so the same agent is the same colour on every render, in every host and
 * in every surface (its figure, its timeline lane, its plate). The ONE colour rule: the timeline imports it too.
 */
export function agentColourIndex(agentId: string): number {
  let hash = 0;
  for (let i = 0; i < agentId.length; i++) hash = (hash * 31 + agentId.charCodeAt(i)) | 0;
  return Math.abs(hash) % AGENT_PALETTE_SIZE;
}

export interface WorldAgent {
  id: string;
  role: string;
  /** What to call it, when that differs from its role (a chat's agent, a sub-agent's handle). */
  name?: string;
  department?: string;
  /** Which adapter reported it (absent for an agent the organisation declared). */
  source?: AgentSource;
  /** The agent that started it (a sub-agent's owner). */
  parentId?: string;
  /** One of a review's crew: it walks in through the city gate (the design's `crew`, M:3658). */
  crew?: boolean;
  /** The workspace's own id of the agent this run works as: a desk given to that agent is this one's too. */
  agentRef?: string;
  lead: boolean;
  executive: boolean;
  state: AgentRunState;
  /** The task it is working on, while it works. */
  task?: string;
  /** The tool its run called last. */
  tool?: string;
  /**
   * Where the agent stands now: the place or file its current call names (a tool call's `place`, else its path). A status that
   * names a state clears it, as does a call naming neither (mockup M:1324-1329); its written files stay in `files`.
   */
  focus?: string;
  /** The board objects its last call names, until its board places that call (`placeCalls.ts`). They go whenever `focus` is set anew. */
  objects?: readonly string[];
  /** What it said last (clipped). */
  said?: string;
  /** When it said it (the event's `ts`), so a speech bubble can age out. */
  saidAt?: number;
  /** Its slot in the agent palette (`agentColourIndex` of its id): the same agent is the same colour everywhere. */
  colorIndex?: number;
  /** What its working run is doing, from its last tool; cleared when the run settles. */
  work?: AgentWork;
  /** Held at a step boundary by a Pause, until Resume: its figure stands still and its plate reads "Paused". */
  paused?: boolean;
  /** Files it has changed: each one is a burst of sparks on the stage. */
  edits?: number;
  /** Messages it has sent, and to whom the last went: each one is an envelope in flight. */
  sent?: number;
  sentTo?: readonly string[];
  /** What its last finished run answered. */
  output?: string;
  runs: number;
  tokens: number;
  spentMc: number;
  /** Simulated external actions it recorded. */
  actions: number;
}

/** A question an agent put to a person, until it is answered: the ONE ask record (an approval is an ask of kind `approval`). */
export interface WorldAsk {
  /** Host stream sequence of the pending request, distinguishing consecutive asks by the same run. */
  openedSeq?: number;
  id: string;
  agentId: string;
  kind: AskKind;
  question: string;
  options: string[];
  /** The tool call an approval is about. */
  tool?: string;
  /** The board objects that call names (`placeCalls.ts`). */
  objects?: readonly string[];
  ts: number;
}

/** A person's decision on one ask. `approved` is the approval inbox's release; a question still names the ask. */
export interface AskDecision {
  readonly askId: string;
  readonly approved: boolean;
  readonly answer?: string;
}

/** The stage reads only the live agents and asks of a WorldState. */
export interface WorldActivityState {
  readonly agents: readonly WorldAgent[];
  readonly asks: readonly WorldAsk[];
  /** The spans agents were held by a Pause (`agentPause.ts`): the timeline draws them on their lanes. */
  readonly pauses?: readonly WorldPause[];
}
