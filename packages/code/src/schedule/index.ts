/**
 * `@builderforce/code/schedule` — runtime-neutral cooperative scheduling: the ONE time-budgeted yield and the ONE event-loop
 * lap every long loop shares (VSIX, cloud Worker, CLI), and the ONE bound on a wait. Pure of host APIs.
 */

export { withinMs, withinMsOrThrow } from './deadline.js';
export {
  createTimeBudget, createTimeBudgetedYield, YIELD_BUDGET_MS, yieldToEventLoop,
  type TimeBudget, type TimeBudgetedYieldOptions,
} from './timeBudgetedYield.js';
