/**
 * The ledger is the single authority over what the workforce may spend: a turn is RESERVED on it before the model is asked
 * (so concurrent runs cannot each spend the whole remainder), settled to its real cost when charged, and nothing new starts
 * once a cap (the day's or the month's) is reached. A cost the gateway reports is charged as measured, never as an estimate.
 * (Per-cap stops and the live caps: `sharedLedgerCaps.test.ts`.)
 */
import { describe, expect, it } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import { createRelayModelTransport } from "@builderforce/agent-env";
import { usdToMillicents } from "@builderforce/spend-contract";
import { EXPECTED_TURN_INPUT_TOKENS, EXPECTED_TURN_OUTPUT_TOKENS, MONTHLY_BUDGET_REACHED, RECENT_TURNS, budgetSpentMessage } from "./spend.js";
import { MC_PER_USD, unknownTurnMc, type PriceLookup } from "./pricing.js";
import { agent, ledgerOf, priced, settleLater, workforceOf } from "./sharedLedgerHarness.js";
import { workforceStatus } from "./status.js";

describe("the ledger reserves a turn before it is asked", () => {
  it("regression: two concurrent runs cannot together exceed the day cap by more than one in-flight settlement", async () => {
    // The day allows $0.01 (1000 mc) and a turn costs 1000 mc: the first run's turn takes the whole remainder.
    let calls = 0;
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const model: ModelTransport = {
      async complete() {
        calls += 1;
        await gate; // the turn is in flight while the other run is checked
        return priced(1_000);
      },
    };
    const { workforce } = workforceOf({ usdPerDay: 0.01 }, model);
    await workforce.start();
    workforce.assign("a", "Draft a post.");
    workforce.assign("b", "Draft another.");
    await settleLater();
    open();
    await workforce.idle();
    // Before: both runs saw the whole remainder and both asked the model (2000 mc). Now the second is refused before its turn.
    expect(calls).toBe(1);
    expect(workforce.spentMc()).toBeLessThanOrEqual(workforce.capMc! + 1_000);
    expect(workforce.spentMc()).toBe(1_000);
  });

  it("regression: the refused run is contained with a reply that names the shared budget, not failed", async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const model: ModelTransport = { async complete() { await gate; return priced(1_000); } };
    const { workforce } = workforceOf({ usdPerDay: 0.01 }, model);
    await workforce.start();
    workforce.assign("a", "Draft a post.");
    workforce.assign("b", "Draft another.");
    await settleLater();
    open();
    await workforce.idle();
    const outputs = workforce.assignments().flatMap((assignment) => (assignment.output ? [assignment.output] : []));
    expect(outputs.some((output) => output.includes("shared spend budget"))).toBe(true);
  });

  it("regression: a run the shared ledger refuses is cancelled with the budget reason, never reported as finished", async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const model: ModelTransport = { async complete() { await gate; return priced(1_000); } };
    const { workforce } = workforceOf({ usdPerDay: 0.01 }, model);
    await workforce.start();
    workforce.assign("a", "Draft a post.");
    workforce.assign("b", "Draft another.");
    await settleLater();
    open();
    await workforce.idle();
    const byStatus = workforce.assignments().map((assignment) => assignment.status).sort();
    expect(byStatus).toEqual(["cancelled", "finished"]);
    expect(workforce.assignments().find((assignment) => assignment.status === "cancelled")!.error).toContain("budget");
  });

  it("regression: no turn starts after suspension, and nothing new is accepted", async () => {
    let calls = 0;
    const model: ModelTransport = { async complete() { calls += 1; return priced(1_000); } };
    const { workforce, events } = workforceOf({ usdPerDay: 0.01 }, model);
    await workforce.start();
    workforce.assign("a", "First.");
    await workforce.idle();
    expect(events.filter((event) => event.type === "budget.threshold.reached")).toHaveLength(1);
    const before = calls;
    expect(workforce.assign("b", "Second.")).toMatchObject({ ok: false, error: expect.stringContaining("budget") });
    await workforce.idle();
    expect(calls).toBe(before);
    expect(workforce.spentMc()).toBe(1_000);
  });
});

describe("the spend ledger (unit)", () => {
  it("reserves in one step: of two meters, only the first fits the remainder", () => {
    const { spend } = ledgerOf({ usdPerDay: 0.01 });
    const first = spend.runMeter(agent, "run-1");
    const second = spend.runMeter(agent, "run-2");
    expect(first.reserve!()).toEqual({ ok: true });
    expect(second.reserve!()).toMatchObject({ ok: false, remainingMc: 0 });
  });

  it("settles a hold to the real cost on charge and frees the rest for the next run", () => {
    const { spend } = ledgerOf({ usdPerDay: 0.1 });
    const first = spend.runMeter(agent, "run-1");
    const second = spend.runMeter(agent, "run-2");
    first.reserve!();
    spend.charge({ mc: 100, estimated: false }, "run-1");
    // The hold was the whole estimate (clamped to the cap); the real cost was 100 mc, so the rest is free again.
    expect(second.reserve!()).toEqual({ ok: true });
    expect(spend.spentMc()).toBe(100);
  });

  it("releases a hold that no charge settled", () => {
    const { spend } = ledgerOf({ usdPerDay: 0.01 });
    const first = spend.runMeter(agent, "run-1");
    const second = spend.runMeter(agent, "run-2");
    first.reserve!();
    expect(second.reserve!()).toMatchObject({ ok: false });
    first.release!();
    expect(second.reserve!()).toEqual({ ok: true });
    spend.releaseRun("run-2");
    expect(spend.remainingMc()).toBeCloseTo(0.01 * MC_PER_USD, 6);
  });

  it("a meter's cap is LIVE: what the run spent plus what the shared ledger has left now", () => {
    const { spend } = ledgerOf({ usdPerDay: 1 });
    const meter = spend.runMeter(agent, "run-1");
    expect(meter.capMc!()).toBe(MC_PER_USD);
    spend.charge({ mc: 30_000, estimated: false }, "run-2"); // another run spent
    expect(meter.capMc!()).toBe(MC_PER_USD - 30_000);
  });

  it("without a cap nothing is held and nothing is refused", () => {
    const { spend } = ledgerOf();
    const meter = spend.runMeter(agent, "run-1");
    expect(meter.reserve!()).toEqual({ ok: true });
    expect(meter.capMc!()).toBeUndefined();
    expect(spend.remainingMc()).toBeUndefined();
  });

  it("estimates a turn from its role's ceiling rate times the expected tokens", () => {
    const book: PriceLookup = { tieredPriceOf: () => ({ input: 1e-6, output: 2e-6 }) };
    const expected = Math.ceil((EXPECTED_TURN_INPUT_TOKENS * 1e-6 + EXPECTED_TURN_OUTPUT_TOKENS * 2e-6) * MC_PER_USD);
    // A $1 day: room for exactly floor(100000 / expected) turns, so the one after is refused with `neededMc` = the estimate.
    const { spend } = ledgerOf({ usdPerDay: 1, priceBook: book, models: ["m"] });
    const refused = (() => {
      for (let n = 0; n < 1_000; n += 1) {
        const result = spend.runMeter(agent, `r${n}`).reserve!();
        if (!result.ok) return result;
      }
      return undefined;
    })();
    expect(refused).toMatchObject({ ok: false, neededMc: expected });
  });

  it("without a rate, estimates from the average of the recent settled turns, else the declared unknown-price turn", () => {
    const { spend } = ledgerOf({ usdPerDay: 10 });
    const fresh = spend.runMeter(agent, "r0").reserve!();
    expect(fresh).toEqual({ ok: true });
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - unknownTurnMc({ inputTokens: EXPECTED_TURN_INPUT_TOKENS, outputTokens: EXPECTED_TURN_OUTPUT_TOKENS }));
    spend.releaseRun("r0");
    for (let n = 0; n < RECENT_TURNS; n += 1) spend.charge({ mc: 1_000, estimated: false });
    spend.runMeter(agent, "r1").reserve!();
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - RECENT_TURNS * 1_000 - 1_000);
  });

  it("regression: budget.updated carries estimated once an unpriced turn is counted, and not before", () => {
    const { spend, events } = ledgerOf({ usdPerDay: 5 });
    spend.charge({ mc: 10, estimated: false });
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).not.toHaveProperty("estimated");
    spend.charge({ mc: 10, estimated: true });
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).toMatchObject({ spentMc: 20, estimated: true });
  });

  it("regression: the monthly cap suspends, and the stop names the month", () => {
    const { spend, events, reasons } = ledgerOf({ usdPerMonth: 0.01 });
    spend.charge({ mc: 1_000, estimated: false });
    expect(reasons).toEqual([MONTHLY_BUDGET_REACHED]);
    expect(events.find((event) => event.type === "budget.threshold.reached")).toMatchObject({ cap: "month", spentMc: 1_000, capMc: 1_000 });
    expect(spend.overBudget()).toBe(true);
    expect(spend.reached()).toBe("month");
    expect(spend.runMeter(agent, "r").reserve!()).toMatchObject({ ok: false });
  });

  it("whichever cap is hit first suspends: the day's here, with the month still open", () => {
    const { spend, events } = ledgerOf({ usdPerDay: 0.01, usdPerMonth: 1 });
    spend.charge({ mc: 1_000, estimated: false });
    const stop = events.find((event) => event.type === "budget.threshold.reached");
    expect(stop).toMatchObject({ capMc: 1_000 });
    expect(stop).not.toHaveProperty("cap");
    expect(spend.reached()).toBe("day");
  });

  it("a new day lifts a daily stop, but a month still spent keeps the workforce stopped; a new month lifts it", () => {
    let at = Date.UTC(2026, 11, 8);
    const { spend } = ledgerOf({ usdPerDay: 1, usdPerMonth: 0.01, at: () => at });
    spend.charge({ mc: 1_000, estimated: false });
    expect(spend.suspended()).toBe(true);
    at = Date.UTC(2026, 11, 9);
    expect(spend.spentMc()).toBe(0);
    expect(spend.suspended()).toBe(true);
    at = Date.UTC(2027, 0, 1);
    expect(spend.suspended()).toBe(false);
    expect(spend.overBudget()).toBe(false);
  });

  it("persists the month bucket with the day's, and a checkpoint from before the monthly cap restores the day as the month's floor", () => {
    const { spend } = ledgerOf({ usdPerMonth: 1 });
    spend.charge({ mc: 500, estimated: true });
    expect(spend.ledger()).toEqual({ day: "2026-12-08", spentMc: 500, estimated: true, month: "2026-12", monthSpentMc: 500, monthEstimated: true });
    const legacy = ledgerOf({ usdPerMonth: 1 });
    legacy.spend.restore({ day: "2026-12-08", spentMc: 700 });
    expect(legacy.spend.ledger()).toMatchObject({ month: "2026-12", monthSpentMc: 700 });
    const restored = ledgerOf({ usdPerMonth: 1 });
    restored.spend.restore(spend.ledger());
    expect(restored.spend.ledger()).toEqual(spend.ledger());
  });

  it("budgetSpentMessage names the cap", () => {
    expect(budgetSpentMessage("day")).toContain("daily");
    expect(budgetSpentMessage("month")).toContain("monthly");
  });
});

describe("a turn whose model has no known price", () => {
  const relayTurn = (usage: Record<string, unknown>): ModelTransport =>
    createRelayModelTransport({
      complete: async () => ({ model: "nobody/no-such-model", choices: [{ finish_reason: "stop", message: { content: "Done." } }], usage }),
    });

  it("regression: an unknown-price turn with a gateway cost charges the gateway cost, as measured", async () => {
    const { workforce, events } = workforceOf({}, relayTurn({ prompt_tokens: 1_000, completion_tokens: 500, cost: 0.0123 }), ["a"]);
    await workforce.start();
    workforce.assign("a", "Draft a post.");
    await workforce.idle();
    expect(workforce.spentMc()).toBe(usdToMillicents(0.0123));
    const turn = events.find((event) => event.type === "run.event" && event.kind === "model.completed");
    expect(turn).not.toHaveProperty("priceUnknown");
    expect(workforceStatus(workforce.org, workforce).priceUnknown).toBe(false);
  });

  it("without a gateway cost it keeps the ceiling estimate and marks it estimated", async () => {
    const { workforce, events } = workforceOf({ usdPerDay: 5 }, relayTurn({ prompt_tokens: 1_000, completion_tokens: 500 }), ["a"]);
    await workforce.start();
    workforce.assign("a", "Draft a post.");
    await workforce.idle();
    expect(workforce.spentMc()).toBe(unknownTurnMc({ inputTokens: 1_000, outputTokens: 500 }));
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).toMatchObject({ estimated: true });
  });
});

describe("the hold follows what a run's turns really cost", () => {
  it("regression: a run whose real turns cost more than the estimate holds its last real cost, so heavy concurrent runs stop within that bound", () => {
    const { spend } = ledgerOf({ usdPerDay: 1 });
    const heavyA = spend.runMeter(agent, "A");
    const heavyB = spend.runMeter(agent, "B");
    // Real turns of 60000 mc, well above the 37500 mc estimate for a 4k/1k turn.
    heavyA.add(60_000, { pricedMc: 60_000 });
    heavyB.add(60_000, { pricedMc: 60_000 });
    expect(heavyA.reserve!()).toEqual({ ok: true });
    // A holds its last real cost, not the estimate: 40000 of the $1 day is left, below B's 60000.
    expect(spend.remainingMc()).toBe(MC_PER_USD - 60_000);
    expect(heavyB.reserve!()).toMatchObject({ ok: false, remainingMc: MC_PER_USD - 60_000, neededMc: 60_000 });
  });
});
