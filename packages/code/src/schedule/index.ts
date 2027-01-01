/**
 * `@builderforce/code/schedule` — runtime-neutral cooperative scheduling: the ONE time-budgeted yield and the ONE event-loop
 * lap every long loop shares (VSIX, cloud Worker, CLI), the ONE bound on a wait, the ONE bounded-width loop and the ONE seam by
 * which a host starts a package's web worker. Pure of host APIs.
 */

export { withinMs, withinMsOrThrow } from './deadline.js';
export { forEachLimited } from './forEachLimited.js';
export { transferablesOf, workerSeam, type HostWorker, type WorkerSeam } from './hostWorker.js';
export {
  createTimeBudget, createTimeBudgetedYield, YIELD_BUDGET_MS, yieldToEventLoop, yieldUnthrottled,
  type TimeBudget, type TimeBudgetedYieldOptions,
} from './timeBudgetedYield.js';
