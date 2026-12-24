import { createTimeBudgetedYield } from "@builderforce/agent-tools/knowledge";

/**
 * Give the thread back to the event loop (I/O callbacks, timers, the webview) before continuing — but only once a slice of
 * work has used its budget (the ONE `createTimeBudgetedYield`, owned by `@builderforce/code/schedule`,
 * `packages/code/src/schedule/timeBudgetedYield.ts`; the agent-tools import re-exports it), so a journal of thousands
 * of frames yields a few times, not once per frame.
 */
export const yieldToEventLoop: () => Promise<void> = createTimeBudgetedYield();
