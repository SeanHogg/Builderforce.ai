import { emptyUsageTotals, mergeUsageTotals } from "../../../../src/shared/usage-totals.js";
import type { CostDailyEntry, UsageSessionEntry, UsageTotals } from "./usageTypes.ts";

function sumTotals(entries: Array<Partial<UsageTotals>>): UsageTotals {
  const totals = emptyUsageTotals();
  for (const entry of entries) {
    mergeUsageTotals(totals, entry);
  }
  return totals;
}

/** Totals of the given sessions; sessions without usage count as zero. */
export function totalsOfSessions(sessions: UsageSessionEntry[]): UsageTotals {
  return sumTotals(sessions.flatMap((session) => (session.usage ? [session.usage] : [])));
}

/** Totals of the selected days, from the daily data (more accurate per day than session totals). */
export function totalsOfDays(costDaily: CostDailyEntry[], days: string[]): UsageTotals {
  return sumTotals(costDaily.filter((entry) => days.includes(entry.date)));
}
