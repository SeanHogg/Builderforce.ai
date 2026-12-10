/**
 * The ledger under each cap: the month's, the day's, and what is left being less than one turn. Also the live caps (`setCaps`):
 * a raised cap lifts the stop it caused. The status read of a stop per cap.
 */
import { describe, expect, it } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import type { WorkforceEvent } from "./events.js";
import { readWorkforce } from "./org.js";
import { DAILY_BUDGET_REACHED, MONTHLY_BUDGET_REACHED } from "./spend.js";
import { agent, ledgerOf, priced, thresholds, workforceOf } from "./sharedLedgerHarness.js";
import { MC_PER_USD } from "./pricing.js";
import { workforceStatus } from "./status.js";

describe("a workforce under a monthly budget", () => {
  it("regression: the monthly cap suspends the workforce, refuses new work, and the status says which cap", async () => {
    const model: ModelTransport = { async complete() { return priced(1_000); } };
    const { workforce, events } = workforceOf({ usdPerMonth: 0.01 }, model);
    await workforce.start();
    workforce.assign("a", "First.");
    await workforce.idle();
    expect(events.find((event) => event.type === "budget.threshold.reached")).toMatchObject({ cap: "month" });
    expect(workforce.assign("b", "Second.")).toMatchObject({ ok: false, error: expect.stringContaining("monthly") });
    expect(workforceStatus(workforce.org, workforce).budgetReached).toEqual({ estimated: false, cap: "month" });
  });
});

describe("a ledger with less left than one turn's hold stops, and says so", () => {
  it("regression: admit refuses, raises the threshold event and suspends when the remainder cannot pay a turn", () => {
    const { spend, events, reasons } = ledgerOf({ usdPerDay: 1 });
    spend.charge({ mc: 99_000, estimated: false }); // 1000 mc left; the next turn is expected to cost the average, 99000
    expect(spend.overBudget()).toBe(false);
    expect(spend.admit(agent)).toBe(false);
    expect(thresholds(events)).toHaveLength(1);
    expect(thresholds(events)[0]).toMatchObject({ capMc: 100_000, spentMc: 99_000 });
    expect(reasons).toEqual([DAILY_BUDGET_REACHED]);
    expect(spend.stoppedBy()).toBe("day");
    expect(spend.admit(agent)).toBe(false);
    expect(thresholds(events)).toHaveLength(1);
  });

  it("regression: a run's reserve on such a ledger surfaces the stop instead of only containing that run", () => {
    const { spend, events, reasons } = ledgerOf({ usdPerDay: 1 });
    spend.charge({ mc: 99_000, estimated: false });
    expect(spend.runMeter(agent, "r").reserve!()).toMatchObject({ ok: false });
    expect(thresholds(events)).toHaveLength(1);
    expect(reasons).toHaveLength(1);
  });

  it("regression: a workforce refuses new work once what is left cannot pay a turn, and raises the stop", async () => {
    const model: ModelTransport = { async complete() { return priced(600); } };
    const { workforce, events } = workforceOf({ usdPerDay: 0.01 }, model);
    await workforce.start();
    workforce.assign("a", "First.");
    await workforce.idle();
    // 400 mc are left; the next turn is expected to cost the 600 mc the last one did.
    expect(events.filter((event) => event.type === "budget.threshold.reached")).toHaveLength(0);
    expect(workforce.assign("b", "Second.")).toMatchObject({ ok: false, error: expect.stringContaining("budget") });
    expect(events.filter((event) => event.type === "budget.threshold.reached")).toHaveLength(1);
  });

  it("regression: one charge that reaches both caps is stopped on the MONTH, which a new day does not lift", () => {
    let at = Date.UTC(2026, 11, 8);
    const { spend, events, reasons } = ledgerOf({ usdPerDay: 0.01, usdPerMonth: 0.01, at: () => at });
    spend.charge({ mc: 1_000, estimated: false });
    expect(spend.reached()).toBe("month");
    expect(thresholds(events)).toHaveLength(1);
    expect(thresholds(events)[0]).toMatchObject({ cap: "month" });
    expect(reasons).toEqual([MONTHLY_BUDGET_REACHED]);
    at = Date.UTC(2026, 11, 9);
    expect(spend.suspended()).toBe(true);
    expect(spend.stoppedBy()).toBe("month");
    expect(thresholds(events)).toHaveLength(1);
  });

  it("regression: a day stop that the month then overtakes is re-announced as the month's when the day rolls over", () => {
    let at = Date.UTC(2026, 11, 8);
    const { spend, events } = ledgerOf({ usdPerDay: 0.01, usdPerMonth: 0.03, at: () => at });
    spend.charge({ mc: 1_000, estimated: false }); // the day's cap: stopped on the day
    expect(thresholds(events).at(-1)).not.toHaveProperty("cap");
    spend.charge({ mc: 2_000, estimated: false }); // calls in flight settle: the month is spent too
    expect(thresholds(events)).toHaveLength(1);
    at = Date.UTC(2026, 11, 9);
    expect(spend.suspended()).toBe(true);
    expect(thresholds(events)).toHaveLength(2);
    expect(thresholds(events).at(-1)).toMatchObject({ cap: "month" });
    expect(spend.stoppedBy()).toBe("month");
  });
});

describe("caps are live: setCaps", () => {
  it("regression: raising the cap that stopped the ledger lifts the stop, emits budget.updated without the stopped mark, and resumes", () => {
    let resumed = 0;
    const { spend, events } = ledgerOf({ usdPerDay: 0.01, onResume: () => (resumed += 1) });
    spend.charge({ mc: 1_000, estimated: false });
    expect(spend.suspended()).toBe(true);
    spend.setCaps({ dayMc: 1 * MC_PER_USD, monthMc: undefined });
    expect(spend.suspended()).toBe(false);
    expect(spend.capMc).toBe(MC_PER_USD);
    expect(resumed).toBe(1);
    const update = events.filter((event) => event.type === "budget.updated").at(-1);
    expect(update).toMatchObject({ spentMc: 1_000, capMc: MC_PER_USD });
    expect(update).not.toHaveProperty("stopped");
    expect(spend.admit(agent)).toBe(true);
  });

  it("regression: lowering a cap under what is already spent stops the ledger at once, and raising another cap does not lift the stop", () => {
    const { spend, events, reasons } = ledgerOf({ usdPerDay: 1, usdPerMonth: 1 });
    spend.charge({ mc: 20_000, estimated: false });
    expect(spend.suspended()).toBe(false);
    spend.setCaps({ dayMc: 10_000, monthMc: MC_PER_USD });
    expect(spend.suspended()).toBe(true);
    expect(reasons).toEqual([DAILY_BUDGET_REACHED]);
    expect(thresholds(events)).toHaveLength(1);
    spend.setCaps({ dayMc: 10_000, monthMc: 5 * MC_PER_USD });
    expect(spend.suspended()).toBe(true);
  });

  it("the same caps change nothing: no event, and a stop that was not a cap (less than a turn left) is not lifted", () => {
    const { spend, events } = ledgerOf({ usdPerDay: 1 });
    spend.charge({ mc: 99_000, estimated: false });
    expect(spend.admit(agent)).toBe(false);
    const before = events.length;
    spend.setCaps({ dayMc: MC_PER_USD, monthMc: undefined });
    expect(events).toHaveLength(before);
    expect(spend.suspended()).toBe(true);
  });

  it("regression: a stop is lifted only by a change to the cap that caused it: editing the OTHER cap leaves the suspension alone", () => {
    let resumed = 0;
    const { spend } = ledgerOf({ usdPerDay: 1, onResume: () => (resumed += 1) });
    spend.charge({ mc: 99_000, estimated: false });
    expect(spend.admit(agent)).toBe(false); // less than a turn left of the DAY: stopped on the day
    spend.setCaps({ dayMc: MC_PER_USD, monthMc: 5 * MC_PER_USD });
    expect(spend.suspended()).toBe(true);
    expect(resumed).toBe(0);
    // Raising the day cap (the cause) does lift it.
    spend.setCaps({ dayMc: 2 * MC_PER_USD, monthMc: 5 * MC_PER_USD });
    expect(spend.suspended()).toBe(false);
    expect(resumed).toBe(1);
  });

  it("regression: a workforce's setBudget lifts the stop, so a refused assignment is accepted again and runs", async () => {
    let calls = 0;
    const model: ModelTransport = { async complete() { calls += 1; return priced(1_000); } };
    const { workforce, events } = workforceOf({ usdPerDay: 0.01 }, model);
    await workforce.start();
    workforce.assign("a", "First.");
    await workforce.idle();
    expect(workforce.assign("b", "Second.")).toMatchObject({ ok: false });
    workforce.setBudget({ usdPerDay: 1 });
    expect(workforce.capMc).toBe(MC_PER_USD);
    expect(workforce.assign("b", "Second.")).toMatchObject({ ok: true });
    await workforce.idle();
    expect(calls).toBe(2);
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).toMatchObject({ capMc: MC_PER_USD });
  });
});

describe("workforceStatus.budgetReached clears per cap", () => {
  const org = readWorkforce({ name: "Capped", agents: { a: { role: "writer", tools: [] } } });
  const at = (events: WorkforceEvent[]) =>
    workforceStatus(org, { events: { history: () => events }, assignments: () => [], approvals: () => [], spentMc: () => 0, capMc: undefined }).budgetReached;
  let seq = 0;
  const event = (body: Record<string, unknown>) => ({ ...body, seq: ++seq, ts: seq }) as unknown as WorkforceEvent;

  it("regression: a month stop is cleared only by an update showing the MONTH back under its cap, never by the day's bucket", () => {
    const stop = event({ type: "budget.threshold.reached", spentMc: 3_000, capMc: 3_000, cap: "month" });
    const dayUnder = event({ type: "budget.updated", spentMc: 10, capMc: 1_000, monthSpentMc: 3_000, monthCapMc: 3_000 });
    expect(at([stop, dayUnder])).toEqual({ estimated: false, cap: "month" });
    const monthUnder = event({ type: "budget.updated", spentMc: 10, capMc: 1_000, monthSpentMc: 10, monthCapMc: 3_000 });
    expect(at([stop, monthUnder])).toBeNull();
  });

  it("regression: a day stop is cleared by the day's bucket under its cap, but not by a settlement that landed after the stop", () => {
    const stop = event({ type: "budget.threshold.reached", spentMc: 1_000, capMc: 1_000 });
    const lateUnder = event({ type: "budget.updated", spentMc: 900, capMc: 1_000, stopped: true });
    expect(at([stop, lateUnder])).toEqual({ estimated: false, cap: "day" });
    const nextDay = event({ type: "budget.updated", spentMc: 10, capMc: 1_000 });
    expect(at([stop, nextDay])).toBeNull();
  });
});
