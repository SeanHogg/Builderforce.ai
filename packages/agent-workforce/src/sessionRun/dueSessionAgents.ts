/** A session's schedule came due: run every assigned agent that has something to do, each to its end. */
import { refusalCodeOf, refusalReason } from "../fetchJson.js";
import { AUTHOR_MAY_NOT_RUN, START_CANCELLED } from "./contract.js";

/** Codes of a start that did not go wrong: the API or a person decided against it. */
const NOT_STARTED_ON_PURPOSE: readonly unknown[] = [AUTHOR_MAY_NOT_RUN, START_CANCELLED];

export interface DueSessionAgent {
  agentRef: string;
  name: string | null;
  instructions: string;
}

/** How this host starts one agent's run and reads how it ended. */
export interface DueSessionAgentPort {
  /** Rejects with why it did not start. */
  start(agentRef: string): Promise<{ runId: number; over: Promise<void> }>;
  read(runId: number): Promise<{ status: string; error: string | null }>;
}

/** An assignment without instructions has nothing to do yet. */
export const agentsWithWork = <A extends DueSessionAgent>(agents: readonly A[]): A[] => agents.filter((agent) => agent.instructions.trim() !== "");

/** What the due agents did. `failures` and `skipped` name the agent and say why; `skipped` is left out when nobody was. */
export interface DueSessionAgentsOutcome {
  ran: number;
  failures: string[];
  /** Agents the API does not start on a schedule, and ones whose start somebody cancelled. */
  skipped?: string[];
}

type AgentEnd = { kind: "ran" } | { kind: "failed" | "skipped"; reason: string };

/** Run one agent to its end. */
async function runToEnd(port: DueSessionAgentPort, agentRef: string): Promise<AgentEnd> {
  try {
    const { runId, over } = await port.start(agentRef);
    await over;
    const run = await port.read(runId);
    return run.status === "succeeded" ? { kind: "ran" } : { kind: "failed", reason: run.error ?? run.status };
  } catch (error) {
    // error-logging: the host's transport has reported the failed request; the scheduled run's report carries the reason.
    return { kind: NOT_STARTED_ON_PURPOSE.includes(refusalCodeOf(error)) ? "skipped" : "failed", reason: refusalReason(error) };
  }
}

/** Run them together. One that did not start or did not succeed is named, and the others go on. */
export async function runDueSessionAgents(agents: readonly DueSessionAgent[], port: DueSessionAgentPort): Promise<DueSessionAgentsOutcome> {
  const ends = await Promise.all(agentsWithWork(agents).map(async (agent) => ({ name: agent.name ?? agent.agentRef, end: await runToEnd(port, agent.agentRef) })));
  const named = (kind: "failed" | "skipped") => ends.flatMap(({ name, end }) => (end.kind === kind ? [`${name}: ${end.reason}`] : []));
  const skipped = named("skipped");
  return { ran: ends.filter(({ end }) => end.kind === "ran").length, failures: named("failed"), ...(skipped.length > 0 ? { skipped } : {}) };
}
