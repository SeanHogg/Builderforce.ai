/**
 * A plan as it is sent to the Knowledge view (AE-G077 Phase 2). `ReviewPlan.removed` now also names every stray path the store
 * held keys for (retire-on-listing), which on a long-lived folder can be thousands of paths. The host keeps the full list
 * (the retire step reads it from the `PlanDetail`); the wire carries the COUNT and a bounded SAMPLE, the way the run record already
 * carries `awaitingJudgeCount` and no list (`reviewRunRecorder.ts` `onTheWireReport`).
 */

import type { ReviewPlan } from "@seanhogg/builderforce-memory/knowledge";

/** The most removed paths a plan sent to the view names; `removedCount` is the whole number. */
export const REMOVED_SAMPLE = 20;

/** A `ReviewPlan` whose `removed` is a sample of at most {@link REMOVED_SAMPLE} paths, with the full count beside it. */
export type WirePlan = ReviewPlan & { removedCount: number };

export const onTheWirePlan = (plan: ReviewPlan): WirePlan => {
  // A hand-built plan (a test's, an older host's) may lack the list: its count is then 0.
  const removed = plan.removed ?? [];
  return { ...plan, removed: removed.slice(0, REMOVED_SAMPLE), removedCount: removed.length };
};
