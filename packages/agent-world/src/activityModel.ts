import type { AgentSource, AskKind } from './protocol.js';

export type AgentRunState = "idle" | "thinking" | "executing" | "waiting" | "failed" | "recovering";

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
  lead: boolean;
  executive: boolean;
  state: AgentRunState;
  /** The task it is working on, while it works. */
  task?: string;
  /** The tool its run called last. */
  tool?: string;
  /** The file its last tool call or change named: where the agent stands in the code. */
  focus?: string;
  /** What it said last (clipped). */
  said?: string;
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
}
