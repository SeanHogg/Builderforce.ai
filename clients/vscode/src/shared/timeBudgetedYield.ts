/**
 * The time-budgeted yield for long synchronous-feeling loops lives in ONE place, `@builderforce/agent-tools/knowledge`
 * (`packages/agent-tools/src/knowledge/timeBudgetedYield.ts`), so the shared packages' loops (symbol index, fact index,
 * graph conversion) and this host's (journal decode, file read) use the same implementation. This re-export keeps the
 * host's import path; reuse it, do not write a second one.
 */
export { createTimeBudgetedYield, YIELD_BUDGET_MS, type TimeBudgetedYieldOptions } from "@builderforce/agent-tools/knowledge";
