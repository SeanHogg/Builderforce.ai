/** The timeline's workforce meter, read from the folded world (`budget.updated`): the running total against its cap. One reading for every host. */
import { millicentsToUsd } from "@builderforce/spend-contract";
import type { WorldState } from "./worldModel.js";

export interface WorldBudgetMeter {
  spent: number;
  cap: number;
  period: "day" | "month";
}

/** Dollars spent against the cap, and which cap it is; no cap ⇒ no meter. */
export function worldBudgetMeter(state: Pick<WorldState, "spentMc" | "capMc" | "budgetCap">): WorldBudgetMeter | undefined {
  if (state.capMc === undefined) return undefined;
  return { spent: millicentsToUsd(state.spentMc), cap: millicentsToUsd(state.capMc), period: state.budgetCap === "month" ? "month" : "day" };
}
