/**
 * DIRECT THE DUE AGENTS (WC-G023) — the ONE run of a scheduled wake that is due for canvas objects, shared by the board's
 * scheduled Play (frontend) and the cloud session container's workforce plugin. Each due agent is handed its card's request
 * through the ONE direction every door uses (`directWorkforceAgent`: assign when idle, steer when busy), then the workforce
 * is awaited. Whatever cannot run is named, never counted as done — one wording: `"<title>: <reason>"`.
 *
 * Which agent a card stands for is `resolveDueObjects`. The page resolves in place ({@link runDueObjects}); the container is
 * handed the API's resolution of the same resolver ({@link runDueAgents}), so it names an agent by its id (no card at hand).
 */
import { dueTitleOf, resolveDueObjects, unsupportedLine, type DueAgent, type DueObjectRow } from "./dueObjects.js";
import { directWorkforceAgent } from "./directWorkforce.js";
import type { Workforce } from "./workforce.js";

export interface DueRunOutcome {
  ran: number;
  failures: string[];
}

export type DueRunWorkforce = Pick<Workforce, "assign" | "assignments" | "idle">;

export async function runDueAgents(
  workforce: DueRunWorkforce,
  agents: readonly DueAgent[],
  options: { unsupported?: readonly string[]; titleOf?: (agent: DueAgent) => string } = {},
): Promise<DueRunOutcome> {
  const failures = [...(options.unsupported ?? [])];
  let ran = 0;
  for (const due of agents) {
    const directed = directWorkforceAgent(due.agentId, due.brief, workforce);
    if (directed.ok) ran += 1;
    else failures.push(`${options.titleOf?.(due) ?? due.agentId}: ${directed.reason}`);
  }
  if (ran > 0) await workforce.idle();
  return { ran, failures };
}

/** Resolve the due `objects` against the workforce's `agentIds`, then direct them. `place` names where it runs. */
export async function runDueObjects(
  workforce: DueRunWorkforce,
  agentIds: readonly string[],
  objects: readonly DueObjectRow[],
  place = "the cloud",
): Promise<DueRunOutcome> {
  const { agents, unsupported } = resolveDueObjects(objects, agentIds);
  return runDueAgents(workforce, agents, {
    unsupported: unsupported.map((entry) => unsupportedLine(entry, place)),
    titleOf: (due) => dueTitleOf(objects.find((object) => object.id === due.objectId) ?? { id: due.objectId, kind: "agent", content: null }),
  });
}
