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

/**
 * Why work was refused or contained for budget: the cap that stopped the workforce, else the cap with the least left (work too big
 * for what remains, with nothing stopped). ONE sentence for every refusal; work that only waits on others' holds is never refused.
 */
export function stoppedMessage(spend: { stoppedBy(): BudgetCap | undefined; tightestCap(): BudgetCap }): string {
  return budgetSpentMessage(spend.stoppedBy() ?? spend.tightestCap());
}

/** The sentence a stop announces itself with: the cap, and whether the spend behind it was an estimate. */
export function reachedMessage(cap: BudgetCap, estimated: boolean): string {
  if (cap === "month") return estimated ? MONTHLY_BUDGET_REACHED_ESTIMATED : MONTHLY_BUDGET_REACHED;
  return estimated ? DAILY_BUDGET_REACHED_ESTIMATED : DAILY_BUDGET_REACHED;
}
