/**
 * A run's phases, each measured by the ONE cost meter (`heapCost.ts`): the review reports its phase through progress events (the
 * phase code lives in the review runner, not here), so a phase starts when the first event names it and ends when another does, or
 * when the run ends. One line per phase: `<prefix>.<phase> heapUsed=… delta=… lagMax=…`.
 */

import { startHeapCost, type HeapCostDeps, type HeapCostHandle } from "./heapCost";

export interface PhaseHeapCost {
  /** The run is now in `phase`; a repeat of the current phase changes nothing. */
  enter(phase: string): void;
  /** The run ended: the open phase is closed. Safe to call twice. */
  end(): void;
}

export function createPhaseHeapCost(prefix: string, deps?: HeapCostDeps): PhaseHeapCost {
  let current: { phase: string; handle: HeapCostHandle } | undefined;
  const close = (): void => {
    current?.handle.finish();
    current = undefined;
  };
  return {
    enter(phase) {
      if (current?.phase === phase) return;
      close();
      current = { phase, handle: startHeapCost(`${prefix}.${phase}`, deps) };
    },
    end: close,
  };
}
