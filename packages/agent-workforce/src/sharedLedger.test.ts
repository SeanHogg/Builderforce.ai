/**
 * The ledger is the single authority over what the workforce may spend: a turn is RESERVED on it before the model is asked
 * (so concurrent runs cannot each spend the whole remainder), settled to its real cost when charged, and nothing new starts
 * once a cap (the day's or the month's) is reached. A cost the gateway reports is charged as measured, never as an estimate.
 */
import { describe, expect, it } from "vitest";
import type { ModelCompletion, ModelTransport } from "@builderforce/agent-run";
import { createRelayModelTransport, type EnvironmentToolPort } from "@builderforce/agent-env";
import { usdToMillicents } from "@builderforce/spend-contract";
import { createEventLog, type WorkforceEvent } from "./events.js";
import { readWorkforce } from "./org.js";
import { DAILY_BUDGET_REACHED, EXPECTED_TURN_INPUT_TOKENS, EXPECTED_TURN_OUTPUT_TOKENS, MONTHLY_BUDGET_REACHED, RECENT_TURNS, budgetSpentMessage, createSpend } from "./spend.js";
import type { WorkforceAgent } from "./org.js";
import { MC_PER_USD, unknownTurnMc, type PriceLookup } from "./pricing.js";
import { workforceStatus } from "./status.js";
import { createWorkforce } from "./workforce.js";

const noEnvironment = (): EnvironmentToolPort => ({ call: async (tool) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) });
const agent = { id: "writer", role: "writer" } as WorkforceAgent;
const settleLater = (ms = 25) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function workforceOf(budget: { usdPerDay?: number; usdPerMonth?: number }, model: ModelTransport, agentIds = ["a", "b"]) {
  const workforce = createWorkforce({
    org: readWorkforce({
      name: "Capped",
      agents: Object.fromEntries(agentIds.map((id) => [id, { role: "writer", tools: [] }])),
      capabilities: { workforce: { budget } },
    }),
    model,
    environment: noEnvironment,
    correlation: { environmentId: "env-1", runtimeId: "rt-1" },
  });
  const events: WorkforceEvent[] = [];
  workforce.events.subscribe((event) => events.push(event));
  return { workforce, events };
}

const priced = (mc: number): ModelCompletion => ({ content: "Done.", usage: { costMc: mc, pricedMc: mc, inputTokens: 10, outputTokens: 5 } });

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
  function setup(options: { usdPerDay?: number; usdPerMonth?: number; priceBook?: PriceLookup; models?: readonly string[]; at?: () => number } = {}) {
    const log = createEventLog();
    const events: WorkforceEvent[] = [];
    log.subscribe((event) => events.push(event));
    const reasons: string[] = [];
    const spend = createSpend({
      log,
      now: options.at ?? (() => Date.UTC(2026, 11, 8)),
      usdPerDay: options.usdPerDay,
      usdPerMonth: options.usdPerMonth,
      priceBook: options.priceBook,
      allowedModels: () => options.models,
      onSuspend: (reason) => reasons.push(reason),
    });
    return { spend, events, reasons };
  }

  it("reserves in one step: of two meters, only the first fits the remainder", () => {
    const { spend } = setup({ usdPerDay: 0.01 });
    const first = spend.runMeter(agent, "run-1");
    const second = spend.runMeter(agent, "run-2");
    expect(first.reserve!()).toEqual({ ok: true });
    expect(second.reserve!()).toMatchObject({ ok: false, remainingMc: 0 });
  });

  it("settles a hold to the real cost on charge and frees the rest for the next run", () => {
    const { spend } = setup({ usdPerDay: 0.1 });
    const first = spend.runMeter(agent, "run-1");
    const second = spend.runMeter(agent, "run-2");
    first.reserve!();
    spend.charge({ mc: 100, estimated: false }, "run-1");
    // The hold was the whole estimate (clamped to the cap); the real cost was 100 mc, so the rest is free again.
    expect(second.reserve!()).toEqual({ ok: true });
    expect(spend.spentMc()).toBe(100);
  });

  it("releases a hold that no charge settled", () => {
    const { spend } = setup({ usdPerDay: 0.01 });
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
    const { spend } = setup({ usdPerDay: 1 });
    const meter = spend.runMeter(agent, "run-1");
    expect(meter.capMc!()).toBe(MC_PER_USD);
    spend.charge({ mc: 30_000, estimated: false }, "run-2"); // another run spent
    expect(meter.capMc!()).toBe(MC_PER_USD - 30_000);
  });

  it("without a cap nothing is held and nothing is refused", () => {
    const { spend } = setup();
    const meter = spend.runMeter(agent, "run-1");
    expect(meter.reserve!()).toEqual({ ok: true });
    expect(meter.capMc!()).toBeUndefined();
    expect(spend.remainingMc()).toBeUndefined();
  });

  it("estimates a turn from its role's ceiling rate times the expected tokens", () => {
    const book: PriceLookup = { tieredPriceOf: () => ({ input: 1e-6, output: 2e-6 }) };
    const expected = Math.ceil((EXPECTED_TURN_INPUT_TOKENS * 1e-6 + EXPECTED_TURN_OUTPUT_TOKENS * 2e-6) * MC_PER_USD);
    // A $1 day: room for exactly floor(100000 / expected) turns, so the one after is refused with `neededMc` = the estimate.
    const { spend } = setup({ usdPerDay: 1, priceBook: book, models: ["m"] });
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
    const { spend } = setup({ usdPerDay: 10 });
    const fresh = spend.runMeter(agent, "r0").reserve!();
    expect(fresh).toEqual({ ok: true });
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - unknownTurnMc({ inputTokens: EXPECTED_TURN_INPUT_TOKENS, outputTokens: EXPECTED_TURN_OUTPUT_TOKENS }));
    spend.releaseRun("r0");
    for (let n = 0; n < RECENT_TURNS; n += 1) spend.charge({ mc: 1_000, estimated: false });
    spend.runMeter(agent, "r1").reserve!();
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - RECENT_TURNS * 1_000 - 1_000);
  });

  it("regression: budget.updated carries estimated once an unpriced turn is counted, and not before", () => {
    const { spend, events } = setup({ usdPerDay: 5 });
    spend.charge({ mc: 10, estimated: false });
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).not.toHaveProperty("estimated");
    spend.charge({ mc: 10, estimated: true });
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).toMatchObject({ spentMc: 20, estimated: true });
  });

  it("regression: the monthly cap suspends, and the stop names the month", () => {
    const { spend, events, reasons } = setup({ usdPerMonth: 0.01 });
    spend.charge({ mc: 1_000, estimated: false });
    expect(reasons).toEqual([MONTHLY_BUDGET_REACHED]);
    expect(events.find((event) => event.type === "budget.threshold.reached")).toMatchObject({ cap: "month", spentMc: 1_000, capMc: 1_000 });
    expect(spend.overBudget()).toBe(true);
    expect(spend.reached()).toBe("month");
    expect(spend.runMeter(agent, "r").reserve!()).toMatchObject({ ok: false });
  });

  it("whichever cap is hit first suspends: the day's here, with the month still open", () => {
    const { spend, events } = setup({ usdPerDay: 0.01, usdPerMonth: 1 });
    spend.charge({ mc: 1_000, estimated: false });
    const stop = events.find((event) => event.type === "budget.threshold.reached");
    expect(stop).toMatchObject({ capMc: 1_000 });
    expect(stop).not.toHaveProperty("cap");
    expect(spend.reached()).toBe("day");
  });

  it("a new day lifts a daily stop, but a month still spent keeps the workforce stopped; a new month lifts it", () => {
    let at = Date.UTC(2026, 11, 8);
    const { spend } = setup({ usdPerDay: 1, usdPerMonth: 0.01, at: () => at });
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
    const { spend } = setup({ usdPerMonth: 1 });
    spend.charge({ mc: 500, estimated: true });
    expect(spend.ledger()).toEqual({ day: "2026-12-08", spentMc: 500, estimated: true, month: "2026-12", monthSpentMc: 500, monthEstimated: true });
    const legacy = setup({ usdPerMonth: 1 });
    legacy.spend.restore({ day: "2026-12-08", spentMc: 700 });
    expect(legacy.spend.ledger()).toMatchObject({ month: "2026-12", monthSpentMc: 700 });
    const restored = setup({ usdPerMonth: 1 });
    restored.spend.restore(spend.ledger());
    expect(restored.spend.ledger()).toEqual(spend.ledger());
  });

  it("budgetSpentMessage names the cap", () => {
    expect(budgetSpentMessage("day")).toContain("daily");
    expect(budgetSpentMessage("month")).toContain("monthly");
  });
});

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
  function setup(usdPerDay: number) {
    const log = createEventLog();
    const events: WorkforceEvent[] = [];
    log.subscribe((event) => events.push(event));
    const reasons: string[] = [];
    const spend = createSpend({ log, now: () => Date.UTC(2026, 11, 8), usdPerDay, onSuspend: (reason) => reasons.push(reason) });
    return { spend, events, reasons };
  }

  it("regression: a run whose real turns cost more than the estimate holds its last real cost, so heavy concurrent runs stop within that bound", () => {
    const { spend } = setup(1);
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

describe("a ledger with less left than one turn's hold stops, and says so", () => {
  function setup(options: { usdPerDay?: number; usdPerMonth?: number; at?: () => number }) {
    const log = createEventLog();
    const events: WorkforceEvent[] = [];
    log.subscribe((event) => events.push(event));
    const reasons: string[] = [];
    const spend = createSpend({ log, now: options.at ?? (() => Date.UTC(2026, 11, 8)), usdPerDay: options.usdPerDay, usdPerMonth: options.usdPerMonth, onSuspend: (reason) => reasons.push(reason) });
    return { spend, events, reasons };
  }
  const thresholds = (events: readonly WorkforceEvent[]) => events.filter((event) => event.type === "budget.threshold.reached");

  it("regression: admit refuses, raises the threshold event and suspends when the remainder cannot pay a turn", () => {
    const { spend, events, reasons } = setup({ usdPerDay: 1 });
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
    const { spend, events, reasons } = setup({ usdPerDay: 1 });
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
    const { spend, events, reasons } = setup({ usdPerDay: 0.01, usdPerMonth: 0.01, at: () => at });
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
    const { spend, events } = setup({ usdPerDay: 0.01, usdPerMonth: 0.03, at: () => at });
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
