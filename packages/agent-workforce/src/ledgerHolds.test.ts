/**
 * How a hold is sized (to the turn: its transcript and its reply), how admission reads what is left (net of what running turns
 * hold), and that a charge is saved without waiting for a run to settle.
 */
import { describe, expect, it, vi } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import { createWorkforce } from "./workforce.js";
import { readWorkforce } from "./org.js";
import { createLedgerPersistence } from "./persistence.js";
import { MC_PER_USD, type PriceLookup } from "./pricing.js";
import { agent, agentOf, ledgerOf, memoryStore, noEnvironment, priced, settleLater, thresholds, workforceOf } from "./sharedLedgerHarness.js";

/** A ceiling rate of $3 in / $15 out per million tokens, for a role allowed one model. */
const BOOK: PriceLookup = { tieredPriceOf: () => ({ input: 3e-6, output: 15e-6 }) };
const sized = (inputTokens: number, outputTokens: number) => Math.ceil((inputTokens * 3e-6 + outputTokens * 15e-6) * MC_PER_USD);

describe("a hold is sized to the turn it is held for", () => {
  it("regression: a 120k-token transcript reserves in proportion to its size, not a typical turn's", () => {
    const { spend } = ledgerOf({ usdPerDay: 10, priceBook: BOOK, models: ["m"] });
    const big = spend.runMeter(agent, "big").reserve!({ inputTokens: 120_000, maxOutputTokens: 4_000 });
    expect(big).toEqual({ ok: true });
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - sized(120_000, 4_000));
    const typical = ledgerOf({ usdPerDay: 10, priceBook: BOOK, models: ["m"] });
    typical.spend.runMeter(agent, "typical").reserve!();
    expect(typical.spend.remainingMc()).toBe(10 * MC_PER_USD - sized(4_000, 1_000));
    expect(sized(120_000, 4_000)).toBeGreaterThan(10 * sized(4_000, 1_000));
  });

  it("regression: concurrent big turns overshoot by no more than the cap allows: the one that does not fit is refused with what it needs", () => {
    const { spend } = ledgerOf({ usdPerDay: 1, priceBook: BOOK, models: ["m"] });
    const need = sized(120_000, 4_000);
    const results = ["r1", "r2", "r3", "r4"].map((id) => spend.runMeter(agent, id).reserve!({ inputTokens: 120_000, maxOutputTokens: 4_000 }));
    expect(results.filter((result) => result.ok)).toHaveLength(Math.floor(MC_PER_USD / need));
    expect(results.find((result) => !result.ok)).toMatchObject({ ok: false, neededMc: need });
    // What is held never exceeds the cap: the worst case of every held turn landing is the cap itself.
    expect(MC_PER_USD - spend.remainingMc()!).toBeLessThanOrEqual(MC_PER_USD);
  });

  it("the run's last real cost is still a floor, and a hold never exceeds the tighter cap", () => {
    const { spend } = ledgerOf({ usdPerDay: 1, priceBook: BOOK, models: ["m"] });
    const meter = spend.runMeter(agent, "run-1");
    meter.add(60_000, { pricedMc: 60_000 });
    meter.reserve!({ inputTokens: 100, maxOutputTokens: 100 });
    expect(spend.remainingMc()).toBe(MC_PER_USD - 60_000);
    const huge = ledgerOf({ usdPerDay: 0.01, priceBook: BOOK, models: ["m"] });
    expect(huge.spend.runMeter(agent, "run-1").reserve!({ inputTokens: 5_000_000, maxOutputTokens: 4_000 })).toEqual({ ok: true });
    expect(huge.spend.remainingMc()).toBe(0);
  });

  it("without a size the typical turn is held, as before", () => {
    const { spend } = ledgerOf({ usdPerDay: 10, priceBook: BOOK, models: ["m"] });
    spend.runMeter(agent, "run-1").reserve!();
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - sized(4_000, 1_000));
  });
});

describe("admission reads what is left net of what running turns hold", () => {
  const RICH: PriceLookup = { tieredPriceOf: () => ({ input: 5e-5, output: 2e-4 }) };
  const turn = Math.ceil((4_000 * 5e-5 + 1_000 * 2e-4) * MC_PER_USD);

  it("regression: admit refuses while other runs' holds leave less than a turn, without stopping the workforce, and admits again when one is released", () => {
    const { spend, events } = ledgerOf({ usdPerDay: 1, priceBook: RICH, models: ["m"] });
    const first = spend.runMeter(agent, "r1");
    const second = spend.runMeter(agent, "r2");
    expect(first.reserve!()).toEqual({ ok: true });
    expect(second.reserve!()).toEqual({ ok: true });
    expect(spend.admit(agent)).toBe(false);
    expect(spend.suspended()).toBe(false);
    expect(thresholds(events)).toHaveLength(0);
    expect(spend.stoppedBy()).toBeUndefined();
    // Work may still QUEUE (judged on settled spend only): the run's own start decides, net of holds.
    expect(spend.admit(agent, { netOfHolds: false })).toBe(true);
    first.release!();
    expect(spend.admit(agent)).toBe(true);
    expect(turn).toBeGreaterThan(0);
  });

  it("regression: admission is judged on the SAME size the run's first reservation will be: a first turn that cannot be paid is refused up front, not admitted and then contained at turn 1", () => {
    const { spend } = ledgerOf({ usdPerDay: 0.04, priceBook: BOOK, models: ["m"] });
    const other = spend.runMeter(agent, "other");
    expect(other.reserve!({ inputTokens: 3_333, maxOutputTokens: 1 })).toEqual({ ok: true }); // holds about 1000 of the 4000 mc
    const first = { inputTokens: 300, maxOutputTokens: 4_000 }; // a 4000-token reply: the whole day's cap
    // Sized as a typical turn (2700 mc) it would be admitted; sized as it will really be held, it is not.
    expect(spend.admit(agent)).toBe(true);
    expect(spend.admit(agent, { size: first })).toBe(false);
    expect(spend.suspended()).toBe(false);
    other.release!();
    expect(spend.admit(agent, { size: first })).toBe(true);
    // And the run's own reservation of that size agrees with the answer admission gave.
    expect(spend.runMeter(agent, "mine").reserve!(first)).toEqual({ ok: true });
  });

  it("regression: work that cannot start while others hold what is left WAITS (never cancelled for it), and is cancelled with the budget's reason once the holder's charge reaches the cap", async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const model: ModelTransport = { async complete() { await gate; return priced(1_000); } };
    const { workforce, events } = workforceOf({ usdPerDay: 0.01 }, model);
    await workforce.start();
    workforce.assign("a", "Holds the whole remainder.");
    await settleLater();
    // `a`'s turn is held and in flight: the day's last 1000 mc are spoken for. `b` queues, and is judged when it starts: it waits.
    expect(workforce.assign("b", "Cannot start.")).toMatchObject({ ok: true });
    await settleLater();
    const waiting = workforce.assignments().find((assignment) => assignment.agentId === "b")!;
    expect(waiting.status).toBe("queued");
    expect(events.filter((event) => event.type === "budget.threshold.reached")).toHaveLength(0);
    open();
    await workforce.idle();
    expect(workforce.assignments().find((assignment) => assignment.agentId === "a")!.status).toBe("finished");
    // a's charge spent the day: the waiting work is cancelled saying so, not left queued and not held-budget wording.
    expect(waiting.status).toBe("cancelled");
    expect(waiting.error).toContain("daily budget");
  });
});

describe("a charge is saved without waiting for the run to settle", () => {
  it("saves soon after a charge, and now before the next reservation or admission reads a ledger that changed", () => {
    const soon = vi.fn();
    const now = vi.fn();
    const { spend } = ledgerOf({ usdPerDay: 1, persistSoon: soon, persistNow: now });
    spend.charge({ mc: 100, estimated: false });
    expect(soon).toHaveBeenCalledTimes(1);
    expect(now).not.toHaveBeenCalled();
    const meter = spend.runMeter(agent, "run-1");
    meter.reserve!();
    expect(now).toHaveBeenCalledTimes(1);
    meter.release!();
    meter.reserve!();
    expect(now).toHaveBeenCalledTimes(1); // nothing changed since
    spend.charge({ mc: 100, estimated: false }, "run-1");
    spend.admit(agent);
    expect(now).toHaveBeenCalledTimes(2);
  });

  it("regression: placing or dropping a HOLD is saved by the debounce alone and never forces a save before the next decision; a charge still does", () => {
    const soon = vi.fn();
    const now = vi.fn();
    const { spend } = ledgerOf({ usdPerDay: 1, persistSoon: soon, persistNow: now });
    const first = spend.runMeter(agent, "run-1");
    first.reserve!();
    expect(soon).toHaveBeenCalledTimes(1);
    // Another run's reservation (and an admission) read the ledger, yet nothing is saved now: only a hold moved.
    spend.runMeter(agent, "run-2").reserve!();
    spend.admit(agent);
    first.release!();
    spend.admit(agent);
    expect(now).not.toHaveBeenCalled();
    spend.charge({ mc: 100, estimated: false });
    spend.admit(agent);
    expect(now).toHaveBeenCalledTimes(1);
  });

  it("regression: one turn costs at most one debounced save: the hold and its settlement coalesce", async () => {
    let saves = 0;
    const persistence = createLedgerPersistence({ debounceMs: 5, prepare: () => (saves += 1, () => undefined), report: () => undefined });
    const { spend } = ledgerOf({ usdPerDay: 1, persistSoon: () => persistence.soon(), persistNow: () => persistence.now() });
    const meter = spend.runMeter(agent, "run-1");
    meter.reserve!();
    spend.charge({ mc: 100, estimated: false }, "run-1");
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(saves).toBe(1);
  });

  it("regression: charges after the last settled run survive a recover", async () => {
    // Turn 1 reads the knowledge base (a charged turn); turn 2 never answers, so the run never settles.
    const model: ModelTransport = {
      async complete(request) {
        const turns = request.messages.filter((message) => message.role === "tool").length;
        if (turns === 0 && agentOf(request)) return { content: "", toolCalls: [{ id: "k-1", name: "knowledge_search", arguments: JSON.stringify({ query: "x" }) }], usage: { costMc: 1_000, pricedMc: 1_000, inputTokens: 10, outputTokens: 5 } };
        return new Promise(() => undefined);
      },
    };
    const store = memoryStore();
    const first = workforceOf({ usdPerDay: 1 }, model, ["a"], { store, tools: ["knowledge.search"] });
    await first.workforce.start();
    first.workforce.assign("a", "Research.");
    await settleLater(60);
    // The run is mid-flight (never settled), yet the ledger was saved with the charge when its next turn was reserved.
    expect(store.saved!.assignments[0]).toMatchObject({ status: "running" });
    expect(store.saved!.ledger.spentMc).toBe(1_000);
    const second = workforceOf({ usdPerDay: 1 }, model, ["a"], { store, tools: ["knowledge.search"] });
    await second.workforce.start();
    expect(second.workforce.spentMc()).toBeGreaterThanOrEqual(1_000);
  });
});

describe("an agent's own budget of zero or less is no budget", () => {
  it("regression: under an organisation cap such an agent still reserves, so two concurrent runs cannot both spend the remainder", async () => {
    let calls = 0;
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const model: ModelTransport = { async complete() { calls += 1; await gate; return priced(1_000); } };
    const org = readWorkforce({ name: "Capped", agents: { a: { role: "writer", tools: [] }, b: { role: "writer", tools: [] } }, capabilities: { workforce: { budget: { usdPerDay: 0.01 } } } });
    const hand = { ...org, agents: org.agents.map((entry) => ({ ...entry, budget: { usd: 0 } })) };
    const workforce = createWorkforce({ org: hand, model, environment: noEnvironment, correlation: { environmentId: "env-1", runtimeId: "rt-1" } });
    await workforce.start();
    workforce.assign("a", "First.");
    workforce.assign("b", "Second.");
    await settleLater();
    open();
    await workforce.idle();
    expect(calls).toBe(1);
    expect(workforce.spentMc()).toBe(1_000);
  });
});
