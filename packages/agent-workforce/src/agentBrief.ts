/**
 * The budget declaration the workforce hands each agent's run; the brief beside it is `organisationBrief` (`persona.ts`).
 * Split out of `workforce.ts`, which owns the workforce's wiring.
 */
import type { EnvAgentDeclaration } from "@builderforce/agent-env";
import type { WorkforceAgent } from "./org.js";

/** The USD cap of a run only the ledger caps: more than any run spends. The kernel consults a run's meter only when the run HAS a USD cap, and the ledger's caps are live (`setBudget`), so it is never the start-up figure. */
export const LEDGER_GOVERNED_USD = 1_000_000_000;

/**
 * An agent's run budget: its own USD cap when it names a positive one (zero or less is no cap, as the kernel reads it), else the ledger governs, whether or not the organisation has a cap yet (`setBudget` can add one while runs are live).
 * It declares no `replyTokens`: a hold's reply side is the model policy's cap, else the transport's known ceiling, else the ledger's one expected reply (`EXPECTED_TURN_OUTPUT_TOKENS`).
 */
export function runBudget(agent: WorkforceAgent): { budget: NonNullable<EnvAgentDeclaration["budget"]> } {
  const own = agent.budget?.usd !== undefined && agent.budget.usd > 0 ? agent.budget.usd : undefined;
  return { budget: { ...agent.budget, usd: own ?? LEDGER_GOVERNED_USD } };
}
