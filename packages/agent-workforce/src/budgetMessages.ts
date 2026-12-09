/** The sentences the workforce says about its budget: why work stopped, and why it was refused. */

/** Which cap stopped the workforce. */
export type BudgetCap = "day" | "month";

export const DAILY_BUDGET_REACHED = "The daily budget was reached.";
export const DAILY_BUDGET_REACHED_ESTIMATED = "The daily budget was reached (counted from an estimate: a model had no known price).";
export const MONTHLY_BUDGET_REACHED = "The monthly budget was reached.";
export const MONTHLY_BUDGET_REACHED_ESTIMATED = "The monthly budget was reached (counted from an estimate: a model had no known price).";

/** What `assign` says when work is refused because the named cap is spent. */
export function budgetSpentMessage(cap: BudgetCap): string {
  return cap === "month"
    ? "The monthly budget is spent; work resumes next month (UTC) or when the budget is raised."
    : "The daily budget is spent; work resumes tomorrow (UTC) or when the budget is raised.";
}

/** What work is told when the budget that is left is held by runs already working (nothing is spent or stopped; it may free up). */
export const BUDGET_HELD_MESSAGE = "The budget that is left is held by work already running; try again when it finishes, or raise the budget.";

/** Why work was refused for budget: the cap that stopped the workforce, else (nothing stopped, runs hold what is left) that the rest is held. ONE sentence for every refusal. */
export function stoppedMessage(spend: { suspended(): boolean; stoppedBy(): BudgetCap | undefined }): string {
  const cap = spend.stoppedBy();
  return cap !== undefined || spend.suspended() ? budgetSpentMessage(cap ?? "day") : BUDGET_HELD_MESSAGE;
}

/** The sentence a stop announces itself with: the cap, and whether the spend behind it was an estimate. */
export function reachedMessage(cap: BudgetCap, estimated: boolean): string {
  if (cap === "month") return estimated ? MONTHLY_BUDGET_REACHED_ESTIMATED : MONTHLY_BUDGET_REACHED;
  return estimated ? DAILY_BUDGET_REACHED_ESTIMATED : DAILY_BUDGET_REACHED;
}
