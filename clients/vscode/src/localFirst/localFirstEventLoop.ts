import { createTimeBudgetedYield } from "../shared/timeBudgetedYield";

/**
 * Give the thread back to the event loop (I/O callbacks, timers, the webview) before continuing — but only once a slice of
 * work has used its budget (`shared/timeBudgetedYield.ts`), so a journal of thousands of frames yields a few times, not once per frame.
 */
export const yieldToEventLoop: () => Promise<void> = createTimeBudgetedYield();
