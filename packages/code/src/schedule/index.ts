/**
 * `@builderforce/code/schedule` — runtime-neutral cooperative scheduling: the ONE time-budgeted yield and the ONE event-loop
 * lap every long loop shares (VSIX, cloud Worker, CLI), the ONE bound on a wait and the ONE bounded-width loop. Pure of host APIs.
 */

export { withinMs, withinMsOrThrow } from './deadline.js';
export { forEachLimited } from './forEachLimited.js';
export {
  createTimeBudget, createTimeBudgetedYield, YIELD_BUDGET_MS, yieldToEventLoop,
  type TimeBudget, type TimeBudgetedYieldOptions,
} from './timeBudgetedYield.js';
