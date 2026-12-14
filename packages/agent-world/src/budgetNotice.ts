/** The stop banner's words: which cap was hit (the day's or the month's), and whether an unpriced turn's estimate counted toward it. */
import type { WorldLabels } from "./workforceLabels.js";
import type { WorldState } from "./worldModel.js";

export function budgetNotice(state: Pick<WorldState, "budgetCap" | "budgetEstimated">, labels: WorldLabels): string {
  if (state.budgetCap === "month") return state.budgetEstimated ? labels.budgetReachedMonthEstimated : labels.budgetReachedMonth;
  return state.budgetEstimated ? labels.budgetReachedEstimated : labels.budgetReached;
}
