/**
 * Following a manifest's budget while its workforce runs. A host that watches the manifest file (the browser's run target, the
 * VS Code extension) calls the function this returns with each new manifest; the budget is read with the SAME reader start-up
 * uses (`readWorkforce`), compared with the last budget actually APPLIED, and handed to `setBudget` only when it really changed.
 * The baseline moves only after `setBudget` succeeded, so a failed apply is retried by the next edit. An absent budget (`{}`) is a
 * real change: it lifts the caps. Nothing here throws: a manifest that cannot be read or a `setBudget` that fails goes to `onError`.
 */
import { readWorkforce, type WorkforceManifest, type WorkforceOrg } from "./org.js";

export type WorkforceBudget = WorkforceOrg["budget"];

const sameBudget = (a: WorkforceBudget, b: WorkforceBudget): boolean => a.usdPerDay === b.usdPerDay && a.usdPerMonth === b.usdPerMonth;

export function followManifestBudget(
  workforce: { setBudget(budget: WorkforceBudget): void },
  initial: WorkforceBudget,
  onError: (error: unknown) => void,
): (nextManifest: unknown) => void {
  let applied: WorkforceBudget = { ...initial };
  return (nextManifest) => {
    try {
      const next = readWorkforce(nextManifest as WorkforceManifest).budget;
      if (sameBudget(applied, next)) return;
      workforce.setBudget(next);
      applied = { ...next };
    } catch (error) {
      try {
        onError(error);
      } catch (reporterError) {
        // A reporter that throws must not break the watcher; the second failure is still said, never swallowed.
        console.error("followManifestBudget: the error reporter threw", reporterError);
      }
    }
  };
}
