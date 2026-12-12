/**
 * Per-DEPARTMENT money: a department's `budget {usdPerDay?, usdPerMonth?}` caps what the agents in it may spend, beside the
 * workforce's own caps. A department bucket resets at the same UTC day and month boundaries as the ledger. This only remembers
 * the buckets; `spendLimits.ts` decides what a reached cap means (it refuses that department's agents, never the workforce).
 */
import { dayOf, monthOf } from "./spendClock.js";

/** A department's caps in millicents; absent ⇒ no such cap. */
export interface DepartmentCap {
  dayMc?: number | undefined;
  monthMc?: number | undefined;
}

/** What a department has spent, as the saved ledger keeps it (the day's, and the month's under a monthly cap). */
export interface DepartmentSpend {
  spentMc: number;
  monthSpentMc?: number;
}

export type DepartmentPeriod = "day" | "month";

export function createDepartmentBook(now: () => number, caps: Readonly<Record<string, DepartmentCap>>) {
  let dayKey = dayOf(now());
  let monthKey = monthOf(now());
  const day = new Map<string, number>();
  const month = new Map<string, number>();
  const announced = new Set<string>();

  const roll = (): void => {
    const at = now();
    if (dayKey !== dayOf(at)) {
      dayKey = dayOf(at);
      day.clear();
      for (const key of [...announced]) if (key.endsWith(":day")) announced.delete(key);
    }
    if (monthKey !== monthOf(at)) {
      monthKey = monthOf(at);
      month.clear();
      for (const key of [...announced]) if (key.endsWith(":month")) announced.delete(key);
    }
  };

  const capOf = (id: string): DepartmentCap | undefined => {
    const cap = caps[id];
    return cap && (cap.dayMc !== undefined || cap.monthMc !== undefined) ? cap : undefined;
  };

  /** The cap this department has reached; the month's before the day's. */
  const reached = (id: string): DepartmentPeriod | undefined => {
    const cap = capOf(id);
    if (!cap) return undefined;
    roll();
    if (cap.monthMc !== undefined && (month.get(id) ?? 0) >= cap.monthMc) return "month";
    if (cap.dayMc !== undefined && (day.get(id) ?? 0) >= cap.dayMc) return "day";
    return undefined;
  };

  return {
    /** The departments that declare a budget. */
    ids: (): string[] => Object.keys(caps).filter((id) => capOf(id) !== undefined),
    cap: capOf,
    /** Count a settled charge against the department. A department with no budget is not tracked. */
    charge(id: string, mc: number): void {
      if (!capOf(id) || !(mc > 0)) return;
      roll();
      day.set(id, (day.get(id) ?? 0) + mc);
      month.set(id, (month.get(id) ?? 0) + mc);
    },
    spentMc: (id: string): number => (roll(), day.get(id) ?? 0),
    monthSpentMc: (id: string): number => (roll(), month.get(id) ?? 0),
    reached,
    /** What the tighter of the department's caps has left (never below 0); absent when it has no cap. */
    leftMc(id: string): number | undefined {
      const cap = capOf(id);
      if (!cap) return undefined;
      roll();
      const left = [cap.dayMc !== undefined ? cap.dayMc - (day.get(id) ?? 0) : undefined, cap.monthMc !== undefined ? cap.monthMc - (month.get(id) ?? 0) : undefined].filter((value): value is number => value !== undefined);
      return Math.max(0, Math.min(...left));
    },
    /** True the FIRST time per period this department's stop on `period` is asked for (the caller announces it then). */
    firstAnnounce(id: string, period: DepartmentPeriod): boolean {
      roll();
      const key = `${id}:${period}`;
      if (announced.has(key)) return false;
      announced.add(key);
      return true;
    },
    /** The buckets for the saved ledger; absent when nothing was spent. */
    snapshot(): Record<string, DepartmentSpend> | undefined {
      roll();
      const out: Record<string, DepartmentSpend> = {};
      for (const id of new Set([...day.keys(), ...month.keys()])) out[id] = { spentMc: day.get(id) ?? 0, monthSpentMc: month.get(id) ?? 0 };
      return Object.keys(out).length > 0 ? out : undefined;
    },
    /**
     * Restore a saved ledger's buckets (`savedDay`/`savedMonth`: the periods it was saved in; a checkpoint from before departments
     * carries none: empty). A bucket saved in an earlier period is dropped by the roll, and a department no longer declared is ignored.
     */
    restore(saved: Record<string, DepartmentSpend> | undefined, savedDay: string, savedMonth: string): void {
      dayKey = savedDay;
      monthKey = savedMonth;
      day.clear();
      month.clear();
      announced.clear();
      for (const [id, spend] of Object.entries(saved ?? {})) {
        if (!capOf(id)) continue;
        day.set(id, Number.isFinite(spend.spentMc) && spend.spentMc > 0 ? spend.spentMc : 0);
        month.set(id, Number.isFinite(spend.monthSpentMc) && (spend.monthSpentMc ?? 0) > 0 ? spend.monthSpentMc! : day.get(id)!);
      }
      roll();
    },
  };
}

export type DepartmentBook = ReturnType<typeof createDepartmentBook>;
