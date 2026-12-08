/**
 * The spend block (`spend.ts`): ONE price for a turn, read by the day ledger and by a run's own meter, counted at the role's
 * CEILING price when the model has none, and flagged as an estimate when the budget stops on it.
 */
import { describe, expect, it } from "vitest";
import { createEventLog, type WorkforceEvent } from "./events.js";
import type { WorkforceAgent } from "./org.js";
import { ceilingRate, MC_PER_USD, turnCharge, UNKNOWN_PRICE_USD_PER_MTOK, UNKNOWN_TURN_TOKENS, unknownTurnMc, type PriceLookup } from "./pricing.js";
import { createSpend, DAILY_BUDGET_REACHED, DAILY_BUDGET_REACHED_ESTIMATED } from "./spend.js";

const agent = { id: "writer", role: "writer" } as WorkforceAgent;
/** USD per TOKEN, as the model catalog quotes it. */
const book: PriceLookup = {
  tieredPriceOf: (model) => ({ cheap: { input: 1e-6, output: 2e-6 }, dear: { input: 1e-5, output: 3e-5 } })[model as "cheap" | "dear"],
};

function setup(options: { usdPerDay?: number; priceBook?: PriceLookup; models?: readonly string[] } = {}) {
  const log = createEventLog();
  const events: WorkforceEvent[] = [];
  log.subscribe((event) => events.push(event));
  const reasons: string[] = [];
  const spend = createSpend({ log, now: () => Date.UTC(2026, 11, 8), usdPerDay: options.usdPerDay, priceBook: options.priceBook, allowedModels: () => options.models, onSuspend: (reason) => reasons.push(reason) });
  return { spend, events, reasons };
}

describe("ceilingRate", () => {
  it("is the dearest priced model of the allowlist", () => {
    expect(ceilingRate(["cheap", "dear", "unlisted"], book)).toEqual({ input: 1e-5, output: 3e-5 });
  });

  it("regression: a tiered long-context model's ceiling is its dearest tier, not its flat rate", () => {
    const tiered: PriceLookup = {
      tieredPriceOf: (model) => (model === "long" ? { input: 1e-6, output: 2e-6, priceTiers: [{ aboveInputTokens: 200_000, input: 4e-6, output: 1.5e-5 }] } : undefined),
    };
    expect(ceilingRate(["long"], tiered)).toEqual({ input: 4e-6, output: 1.5e-5 });
    // A flat model dearer than the tiered model's flat rate but cheaper than its tier does not win.
    const mixed: PriceLookup = { tieredPriceOf: (model) => (model === "flat" ? { input: 3e-6, output: 5e-6 } : tiered.tieredPriceOf(model)) };
    expect(ceilingRate(["flat", "long"], mixed)).toEqual({ input: 4e-6, output: 1.5e-5 });
  });

  it("is absent without an allowlist, a book, or any priced model", () => {
    expect(ceilingRate(undefined, book)).toBeUndefined();
    expect(ceilingRate([], book)).toBeUndefined();
    expect(ceilingRate(["dear"], undefined)).toBeUndefined();
    expect(ceilingRate(["unlisted"], book)).toBeUndefined();
  });
});

describe("turnCharge", () => {
  it("never overrides a known price", () => {
    expect(turnCharge({ pricedMc: 40, inputTokens: 1_000_000 }, { input: 1, output: 1 })).toEqual({ mc: 40, estimated: false });
  });

  it("counts an unpriced turn at the ceiling, from its own input and output tokens", () => {
    // 1000 in x $0.00001 + 500 out x $0.00003 = $0.025.
    expect(turnCharge({ inputTokens: 1_000, outputTokens: 500 }, { input: 1e-5, output: 3e-5 })).toEqual({ mc: 2_500, estimated: true });
  });

  it("counts a turn without usage at the declared default size, at the ceiling's dearer side", () => {
    expect(turnCharge(undefined, { input: 1e-5, output: 3e-5 })).toEqual({ mc: Math.ceil(UNKNOWN_TURN_TOKENS * 3e-5 * MC_PER_USD - 1e-6), estimated: true });
  });

  it("falls back to the declared rate only without a ceiling", () => {
    expect(turnCharge({ inputTokens: 1_000 })).toEqual({ mc: unknownTurnMc({ inputTokens: 1_000 }), estimated: true });
    expect(turnCharge(undefined)).toEqual({ mc: unknownTurnMc(), estimated: true });
  });
});

describe("the spend block", () => {
  it("regression: an unpriced 200k-token turn trips a $5 run cap", () => {
    const { spend } = setup({ usdPerDay: 5 });
    const meter = spend.runMeter(agent);
    meter.add(undefined, { inputTokens: 150_000, outputTokens: 50_000 });
    // 200k tokens at the fallback rate is $15: over the run's $5 cap (it was the flat $0.15 before).
    expect(meter.spentMc()).toBe(Math.ceil((200_000 / 1_000_000) * UNKNOWN_PRICE_USD_PER_MTOK * MC_PER_USD));
    expect(meter.spentMc()).toBeGreaterThan(5 * MC_PER_USD);
    expect(meter.unpricedCalls()).toBe(1);
  });

  it("regression: the ledger and the run's meter charge a 100-token unpriced turn the same", () => {
    const { spend } = setup();
    const usage = { inputTokens: 60, outputTokens: 40 };
    const meter = spend.runMeter(agent);
    meter.add(undefined, usage);
    expect(meter.spentMc()).toBe(spend.priceTurn(agent, usage).mc);
    expect(meter.spentMc()).toBe(unknownTurnMc(usage));
    spend.charge(spend.priceTurn(agent, usage));
    expect(spend.spentMc()).toBe(meter.spentMc());
  });

  it("regression: the ceiling comes from the allowlist, for the ledger and the meter alike", () => {
    const { spend } = setup({ priceBook: book, models: ["cheap", "dear"] });
    const usage = { inputTokens: 1_000, outputTokens: 500 };
    const meter = spend.runMeter(agent);
    meter.add(undefined, usage);
    expect(meter.spentMc()).toBe(2_500);
    expect(spend.priceTurn(agent, usage)).toEqual({ mc: 2_500, estimated: true });
  });

  it("regression: the fallback applies only when no allowed model is priced", () => {
    const usage = { inputTokens: 1_000, outputTokens: 500 };
    expect(setup({ priceBook: book, models: ["unlisted"] }).spend.priceTurn(agent, usage).mc).toBe(unknownTurnMc(usage));
    expect(setup({ priceBook: book }).spend.priceTurn(agent, usage).mc).toBe(unknownTurnMc(usage));
  });

  it("regression: no turn is free without a price (the workforce relay is the cloud gateway; there is no local-turn marker)", () => {
    const { spend } = setup({ priceBook: book, models: ["dear"] });
    const meter = spend.runMeter(agent);
    // A stray `local` flag on the usage is not a recognised marker: the turn is still counted at the ceiling and flagged.
    meter.add(undefined, { inputTokens: 9_000, local: true } as { inputTokens: number });
    expect(meter.spentMc()).toBeGreaterThan(0);
    expect(meter.unpricedCalls()).toBe(1);
    expect(spend.priceTurn(agent, { inputTokens: 9_000, local: true } as { inputTokens: number })).toMatchObject({ estimated: true });
  });

  it("regression: a known price is never overridden by the ceiling", () => {
    const { spend } = setup({ priceBook: book, models: ["dear"] });
    const meter = spend.runMeter(agent);
    meter.add(40, { inputTokens: 1_000_000, pricedMc: 40 });
    expect(meter.spentMc()).toBe(40);
    expect(meter.unpricedCalls()).toBe(0);
  });

  it("regression: a stop that came from an estimate says so in the event and the reason", () => {
    const { spend, events, reasons } = setup({ usdPerDay: 0.001 });
    spend.charge(spend.priceTurn(agent, { inputTokens: 1_000 }));
    expect(events.find((event) => event.type === "budget.threshold.reached")).toMatchObject({ estimated: true });
    expect(reasons).toEqual([DAILY_BUDGET_REACHED_ESTIMATED]);
  });

  it("a stop on measured prices is not flagged estimated", () => {
    const { spend, events, reasons } = setup({ usdPerDay: 0.001 });
    spend.charge({ mc: 1_000, estimated: false });
    expect(events.find((event) => event.type === "budget.threshold.reached")).not.toHaveProperty("estimated");
    expect(reasons).toEqual([DAILY_BUDGET_REACHED]);
  });
});
