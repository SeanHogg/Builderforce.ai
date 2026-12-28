/**
 * The replicated store's full reads, measured by the ONE cost meter (`heapCost.ts`, AE-G077): `facts(scope)` and `relations(scope)`
 * pull a whole scope's rows (from the local snapshot, or read through from the platform), which is where whole-repository data
 * lands on the host's heap. Extract reads and writes share a host time budget. Methods stay bound to the real store, so the store's own state
 * (private fields, the optional cache and re-check channel) is never seen through the wrapper.
 */

import { createTimeBudgetedYield } from "@builderforce/agent-tools/time-budgeted-yield";
import type { KnowledgeStore } from "@seanhogg/builderforce-memory/knowledge";
import { withHeapCost, type HeapCostDeps } from "../diagnostics/heapCost";

const MEASURED = new Set<PropertyKey>(["facts", "relations"]);

export function measuredStore<S extends KnowledgeStore>(store: S, deps?: HeapCostDeps, pause = createTimeBudgetedYield({ budgetMs: 16 })): S {
  if (!store || typeof store !== "object") return store;
  return new Proxy(store, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop, target);
      if (typeof value !== "function") return value;
      const bound = (value as (...args: unknown[]) => unknown).bind(target);
      // A scan can commit thousands of cached, same-hash extracts without waiting for I/O.
      // Start each write in caller order and give input a turn after the completed mutation.
      if (prop === "putExtracted" || prop === "getExtracted") return async (...args: unknown[]) => {
        const result = await bound(...args);
        await pause();
        return result;
      };
      return MEASURED.has(prop) ? (...args: unknown[]) => withHeapCost(`replicatedStore.${String(prop)}`, () => bound(...args) as Promise<unknown>, deps) : bound;
    },
  });
}
