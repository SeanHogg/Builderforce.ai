/**
 * The ledger's lifecycle across a workforce's life: a refusal outlives the release of its hold until it is read, an
 * organisation cap added while runs are live still stops them, outstanding holds survive a reload as estimated charges, a stop
 * waits for cancelled runs before its final save, and a rate-less agent's hold scales with the turn's size.
 */
import { describe, expect, it } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import { MC_PER_USD, type PriceLookup } from "./pricing.js";
import { agent, agentOf, ledgerOf, memoryStore, priced, settleLater, workforceOf } from "./sharedLedgerHarness.js";

const toolTurn = (mc: number) => ({ content: "", toolCalls: [{ id: "k-1", name: "knowledge_search", arguments: JSON.stringify({ query: "x" }) }], usage: { costMc: mc, pricedMc: mc, inputTokens: 10, outputTokens: 5 } });

describe("a refusal is kept until it is read", () => {
  it("regression: releasing a refused run's hold does not clear its refusal; forgetRun does; a later successful reserve does too", () => {
    const { spend } = ledgerOf({ usdPerDay: 0.01 });
    const first = spend.runMeter(agent, "r1");
    const second = spend.runMeter(agent, "r2");
    expect(first.reserve!()).toEqual({ ok: true });
    // The day is spent: the ledger stops, and r2's reservation is refused for good (a refusal only for r1's hold would WAIT, and is no refusal).
    spend.charge({ mc: 1_000, estimated: false }, "r1");
    expect(second.reserve!()).toMatchObject({ ok: false });
    expect(spend.wasRefused("r2")).toBe(true);
    second.release!();
    spend.releaseRun("r2");
    expect(spend.wasRefused("r2")).toBe(true);
    spend.forgetRun("r2");
    expect(spend.wasRefused("r2")).toBe(false);
    // A refusal that a later reserve overturns is not left behind either.
    expect(second.reserve!()).toMatchObject({ ok: false });
    expect(spend.wasRefused("r2")).toBe(true);
    spend.setCaps({ dayMc: 100_000, monthMc: undefined });
    expect(second.reserve!()).toEqual({ ok: true });
    expect(spend.wasRefused("r2")).toBe(false);
  });
});

describe("every run has a kernel budget, whether or not the organisation had a cap at construction", () => {
  it("regression: an uncapped workforce, then setBudget, then concurrent runs stop at their next turn", async () => {
    let requests = 0;
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const model: ModelTransport = {
      async complete() {
        requests += 1;
        await gate;
        return toolTurn(1_000);
      },
    };
    const { workforce } = workforceOf({}, model, ["a", "b"], { tools: ["knowledge.search"], limits: { concurrentRuns: 2 } });
    await workforce.start();
    expect(workforce.capMc).toBeUndefined();
    workforce.assign("a", "First.");
    workforce.assign("b", "Second.");
    await settleLater();
    expect(requests).toBe(2);
    // The cap arrives while both are in flight; their first turns land (charged), and neither takes a second turn.
    workforce.setBudget({ usdPerDay: 0.01 });
    open();
    await workforce.idle();
    expect(requests).toBe(2);
    expect(workforce.assignments().map((assignment) => assignment.status)).toEqual(["cancelled", "cancelled"]);
  });
});

describe("outstanding holds persist and are booked as estimated charges on restore", () => {
  it("regression: a hold placed for a turn in flight is in the saved ledger, and a restored workforce counts it as spent, estimated", async () => {
    const model: ModelTransport = { complete: () => new Promise(() => undefined) };
    const store = memoryStore();
    const first = workforceOf({ usdPerDay: 1 }, model, ["a"], { store, persistDebounceMs: 5 });
    await first.workforce.start();
    first.workforce.assign("a", "Mid-turn.");
    await settleLater(60); // past the (shortened) save debounce
    const holds = store.saved!.ledger.holds;
    expect(holds).toBeDefined();
    const held = Object.values(holds!)[0]!;
    expect(held).toBeGreaterThan(0);
    const second = workforceOf({ usdPerDay: 1 }, model, ["a"], { store, persistDebounceMs: 5 });
    await second.workforce.start();
    expect(second.workforce.spentMc()).toBeGreaterThanOrEqual(held);
  });

  it("unit: restore books each saved hold as an estimated charge and leaves none outstanding", () => {
    const { spend } = ledgerOf({ usdPerDay: 1 });
    spend.restore({ day: "2026-12-08", spentMc: 1_000, month: "2026-12", monthSpentMc: 1_000, holds: { "run-1": 500, "run-2": 700 } });
    expect(spend.spentMc()).toBe(2_200);
    expect(spend.ledger()).toMatchObject({ estimated: true, monthEstimated: true });
    expect(spend.ledger().holds).toBeUndefined();
  });
});

describe("stop() waits for cancelled runs, then saves last", () => {
  it("regression: the final save includes the forfeited hold of a run cancelled mid-turn", async () => {
    const model: ModelTransport = {
      complete: (_request, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new Error("The request was aborted.")));
        }),
    };
    const store = memoryStore();
    const { workforce } = workforceOf({ usdPerDay: 1 }, model, ["a"], { store });
    await workforce.start();
    workforce.assign("a", "Mid-turn.");
    await settleLater();
    await workforce.stop("closed");
    // The hold was charged (estimated) by the cancel, and that charge is in the last save, not lost behind it.
    expect(store.saved!.ledger.spentMc).toBeGreaterThan(0);
    expect(store.saved!.ledger.estimated).toBe(true);
    expect(store.saved!.assignments[0]!.status).toBe("cancelled");
  });

  it("regression: a stopped workforce saves nothing more (a late charge cannot overwrite what replaced it)", async () => {
    const model: ModelTransport = { complete: async () => toolTurn(10) };
    const store = memoryStore();
    const { workforce, events } = workforceOf({ usdPerDay: 1 }, model, ["a"], { store, persistDebounceMs: 5 });
    await workforce.start();
    await workforce.stop("closed");
    const saves = store.saves;
    const checkpointed = events.filter((event) => event.type === "runtime.checkpointed").length;
    await workforce.checkpoint();
    await settleLater(60);
    expect(store.saves).toBe(saves);
    // It does not say it checkpointed either.
    expect(events.filter((event) => event.type === "runtime.checkpointed")).toHaveLength(checkpointed);
  });
});

describe("a rate-less agent holds the per-token average times the turn's size", () => {
  it("regression: after settled turns of 1000 mc, a turn ten times the typical size holds ten times the average", () => {
    const { spend } = ledgerOf({ usdPerDay: 10 });
    for (let i = 0; i < 3; i += 1) {
      spend.runMeter(agent, `s${i}`).reserve!();
      spend.charge({ mc: 1_000, estimated: false }, `s${i}`);
    }
    const settled = spend.spentMc();
    spend.runMeter(agent, "big").reserve!({ inputTokens: 49_000, maxOutputTokens: 1_000 });
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - settled - 10_000);
    spend.releaseRun("big");
    spend.runMeter(agent, "typical").reserve!();
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - settled - 1_000);
  });
});

describe("a turn refused only for budget OTHER runs hold WAITS for room, in the same run", () => {
  /**
   * Day cap 13500 mc, a book of $3/$15 per million. Run `b` holds one turn open (about 1.9k mc). Run `a` spends 6000 on a tool turn,
   * so its next turn needs 6000 (its last real cost is the floor): settled spend (7500 left) would pay it, but `b`'s hold leaves
   * only about 5.5k, so a's NEXT reserve is refused for the peer's hold alone. Once `b` settles (1000) 6500 is left and it fits.
   */
  function twoRuns() {
    const book: PriceLookup = { tieredPriceOf: () => ({ input: 3e-6, output: 15e-6 }) };
    const requests = { a: 0, b: 0 };
    const seenByA: string[] = [];
    let openB!: () => void;
    const gateB = new Promise<void>((resolve) => (openB = resolve));
    const model: ModelTransport = {
      async complete(request) {
        if (agentOf(request) === "b") {
          requests.b += 1;
          await gateB;
          return priced(1_000);
        }
        requests.a += 1;
        seenByA.push(JSON.stringify(request.messages));
        return requests.a === 1 ? toolTurn(6_000) : priced(1_000);
      },
    };
    const built = workforceOf({ usdPerDay: 0.135 }, model, ["a", "b"], { tools: ["knowledge.search"], priceBook: book, allowedModels: () => ["m"] });
    const a = () => built.workforce.assignments().find((assignment) => assignment.agentId === "a")!;
    return { ...built, requests, seenByA, openB: () => openB(), a };
  }

  it("regression: a's next turn waits while b holds what is left; b completes; a CONTINUES the same transcript (no repeated turn) and is charged once per turn", async () => {
    const t = twoRuns();
    await t.workforce.start();
    t.workforce.assign("b", "Holds a turn open.");
    t.workforce.assign("a", "Research, then draft.");
    await settleLater();
    // a is neither cancelled, nor re-queued, nor finished: it is running and waiting (holding nothing).
    expect(t.a().status).toBe("running");
    expect(t.requests.a).toBe(1);
    expect(t.events.some((event) => event.type === "run.settled" && event.agentId === "a")).toBe(false);
    expect(t.workforce.spentMc()).toBe(6_000);
    t.openB();
    await t.workforce.idle();
    expect(t.a().status).toBe("finished");
    expect(t.a().task).not.toContain("is resumed");
    // Two requests, the second carrying the first's tool turn: the same run, never started again from the top.
    expect(t.requests.a).toBe(2);
    expect(t.seenByA[1]).toContain("knowledge_search");
    expect(t.events.filter((event) => event.type === "task.assigned" && event.agentId === "a")).toHaveLength(1);
    // Charged once per turn: 6000 + 1000 (a) + 1000 (b).
    expect(t.workforce.spentMc()).toBe(8_000);
  });

  it("regression: a cancel during the wait aborts it cleanly: no hold left, no charge for the turn that never went out", async () => {
    const t = twoRuns();
    await t.workforce.start();
    t.workforce.assign("b", "Holds a turn open.");
    t.workforce.assign("a", "Research, then draft.");
    await settleLater();
    expect(t.workforce.cancelAgent("a")).toBe(true);
    await settleLater();
    expect(t.a().status).toBe("cancelled");
    expect(t.requests.a).toBe(1);
    t.openB();
    await t.workforce.idle();
    // Only what really ran was charged (a's first turn and b's): nothing was forfeited for the turn that waited.
    expect(t.workforce.spentMc()).toBe(7_000);
    expect(t.events.filter((event) => event.type === "budget.updated").some((event) => "estimated" in event && event.estimated === true)).toBe(false);
  });

  it("regression: a stop of the ledger during the wait contains the run with the budget's reason", async () => {
    const t = twoRuns();
    await t.workforce.start();
    t.workforce.assign("b", "Holds a turn open.");
    t.workforce.assign("a", "Research, then draft.");
    await settleLater();
    expect(t.a().status).toBe("running");
    // The cap is lowered to what is already spent: the ledger stops, and the waiting run asks again and is refused for good.
    t.workforce.setBudget({ usdPerDay: 0.06 });
    await settleLater();
    expect(t.a().status).toBe("cancelled");
    expect(t.a().error).toContain("budget");
    expect(t.requests.a).toBe(1);
    t.openB();
    await t.workforce.idle();
  });

  it("regression: a cap raised during the wait lets the waiting run proceed at once, while the peer is still in flight", async () => {
    const t = twoRuns();
    await t.workforce.start();
    t.workforce.assign("b", "Holds a turn open.");
    t.workforce.assign("a", "Research, then draft.");
    await settleLater();
    expect(t.a().status).toBe("running");
    t.workforce.setBudget({ usdPerDay: 0.5 });
    await settleLater();
    expect(t.a().status).toBe("finished");
    expect(t.requests.a).toBe(2);
    t.openB();
    await t.workforce.idle();
  });
});
