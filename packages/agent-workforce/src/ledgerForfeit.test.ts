/**
 * What happens to the money a model call may have cost when its run is stopped. A budget stop never aborts a call in flight: it
 * completes and is charged. A person's cancel does abort it, and the hold that call placed is then charged as an ESTIMATE (the
 * provider may still bill it), never silently returned.
 */
import { describe, expect, it } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import { agent, agentOf, ledgerOf, priced, settleLater, workforceOf } from "./sharedLedgerHarness.js";
import { MC_PER_USD, unknownTurnMc } from "./pricing.js";
import { EXPECTED_TURN_INPUT_TOKENS, EXPECTED_TURN_OUTPUT_TOKENS } from "./spend.js";

describe("forfeit: a hold whose request was abandoned is charged as an estimate", () => {
  const typicalTurn = unknownTurnMc({ inputTokens: EXPECTED_TURN_INPUT_TOKENS, outputTokens: EXPECTED_TURN_OUTPUT_TOKENS });

  it("charges the hold, marked estimated, and frees nothing", () => {
    const { spend, events } = ledgerOf({ usdPerDay: 1 });
    const meter = spend.runMeter(agent, "run-1");
    expect(meter.reserve!()).toEqual({ ok: true });
    meter.forfeit!();
    expect(spend.spentMc()).toBe(typicalTurn);
    expect(spend.remainingMc()).toBe(MC_PER_USD - typicalTurn);
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).toMatchObject({ spentMc: typicalTurn, estimated: true });
  });

  it("is the same as charging the hold as an estimate, and happens once", () => {
    const forfeited = ledgerOf({ usdPerDay: 1 });
    // The kernel's cancel path forfeits through the run's own meter (`UsdBudget.forfeit`), the only way a hold is forfeited.
    const meter = forfeited.spend.runMeter(agent, "run-1");
    meter.reserve!();
    meter.forfeit!();
    meter.forfeit!();
    const charged = ledgerOf({ usdPerDay: 1 });
    charged.spend.runMeter(agent, "run-1").reserve!();
    charged.spend.charge({ mc: typicalTurn, estimated: true }, "run-1");
    expect(forfeited.spend.ledger()).toEqual(charged.spend.ledger());
  });

  it("forfeits nothing when no hold is placed or it was already settled", () => {
    const { spend } = ledgerOf({ usdPerDay: 1 });
    const meter = spend.runMeter(agent, "run-1");
    meter.forfeit!();
    expect(spend.spentMc()).toBe(0);
    meter.reserve!();
    spend.charge({ mc: 100, estimated: false }, "run-1");
    meter.forfeit!();
    expect(spend.spentMc()).toBe(100);
  });

  it("does not count as a settled turn: the next hold is still sized as a fresh ledger's", () => {
    const { spend } = ledgerOf({ usdPerDay: 10 });
    const meter = spend.runMeter(agent, "run-1");
    meter.reserve!();
    meter.forfeit!();
    spend.runMeter(agent, "run-2").reserve!();
    expect(spend.remainingMc()).toBe(10 * MC_PER_USD - typicalTurn - typicalTurn);
  });
});

/** A model that holds every call open until `release()`, and never aborts it unless the run's signal does. */
function gatedModel() {
  const calls: Array<{ agent: string | undefined; signal: AbortSignal | undefined }> = [];
  let open!: () => void;
  const gate = new Promise<void>((resolve) => (open = resolve));
  const model: ModelTransport = {
    async complete(request, signal) {
      calls.push({ agent: agentOf(request), signal });
      await new Promise<void>((resolve, reject) => {
        void gate.then(resolve);
        signal?.addEventListener("abort", () => reject(new Error("The request was aborted.")));
      });
      return priced(500);
    },
  };
  return { model, calls, release: () => open() };
}

describe("a budget stop lets the call in flight complete and charge", () => {
  it("regression: a suspension does not abort a request in flight; it completes, is charged, and the run ends at its next turn", async () => {
    const { model: slow, calls, release } = gatedModel();
    // Run `b` finishes at once with a charge that reaches the day cap; run `a` is still in flight when the stop comes.
    const model: ModelTransport = { complete: (request, signal) => (agentOf(request) === "b" ? Promise.resolve(priced(100_000)) : slow.complete(request, signal)) };
    const { workforce, events } = workforceOf({ usdPerDay: 1 }, model);
    await workforce.start();
    workforce.assign("a", "Slow draft.");
    workforce.assign("b", "Quick draft.");
    await settleLater();
    expect(events.filter((event) => event.type === "budget.threshold.reached")).toHaveLength(1);
    // The stop did not abort a's request.
    expect(calls).toHaveLength(1);
    expect(calls[0]!.signal?.aborted).toBe(false);
    release();
    await workforce.idle();
    // Its answer was charged (the money was spent), after the stop.
    expect(workforce.spentMc()).toBe(100_500);
    expect(workforce.assignments().find((assignment) => assignment.agentId === "a")!.status).toBe("finished");
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).toMatchObject({ spentMc: 100_500, stopped: true });
  });

  it("regression: a run whose NEXT turn the ledger refuses after the stop makes no second request and ends cancelled, never finished", async () => {
    // Run `a`'s first turn is a tool call (so it has a next turn), held open; any second request of `a` is recorded.
    let aRequests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const model: ModelTransport = {
      complete: async (request) => {
        if (agentOf(request) === "b") return priced(100_000);
        aRequests += 1;
        await gate;
        return { content: "", toolCalls: [{ id: "k-1", name: "knowledge_search", arguments: JSON.stringify({ query: "x" }) }], usage: { costMc: 500, pricedMc: 500, inputTokens: 10, outputTokens: 5 } };
      },
    };
    const { workforce } = workforceOf({ usdPerDay: 1 }, model, ["a", "b"], { tools: ["knowledge.search"] });
    await workforce.start();
    workforce.assign("a", "Slow draft.");
    workforce.assign("b", "Quick draft.");
    await settleLater();
    release();
    await workforce.idle();
    expect(workforce.spentMc()).toBe(100_500);
    expect(aRequests).toBe(1);
    expect(workforce.assignments().find((assignment) => assignment.agentId === "a")!.status).toBe("cancelled");
  });
});

describe("a person's cancel aborts the call in flight, and its hold is charged as an estimate", () => {
  it("regression: a cancel mid-turn leaves the hold charged, marked estimated, not returned to the ledger", async () => {
    const { model, calls } = gatedModel();
    const { workforce, events } = workforceOf({ usdPerDay: 1 }, model, ["a"]);
    await workforce.start();
    workforce.assign("a", "Slow draft.");
    await settleLater();
    expect(calls).toHaveLength(1);
    expect(workforce.cancelAgent("a")).toBe(true);
    await workforce.idle();
    expect(calls[0]!.signal?.aborted).toBe(true);
    // The hold was charged (the provider may still bill the request) as an estimate.
    expect(workforce.spentMc()).toBeGreaterThan(0);
    expect(workforce.spentMc()).toBeLessThan(MC_PER_USD);
    expect(events.filter((event) => event.type === "budget.updated").at(-1)).toMatchObject({ estimated: true });
    expect(workforce.assignments()[0]!.status).toBe("cancelled");
  });

  it("a cancelled queued assignment never sent a request: nothing is charged for it", async () => {
    const { model } = gatedModel();
    const { workforce } = workforceOf({ usdPerDay: 1 }, model, ["a", "b"], { limits: { concurrentRuns: 1 } });
    await workforce.start();
    workforce.assign("a", "Slow draft.");
    workforce.assign("b", "Queued behind it.");
    await settleLater();
    // `b` is still queued: cancelling it spends nothing (no request, no hold).
    expect(workforce.cancelAgent("b")).toBe(true);
    expect(workforce.spentMc()).toBe(0);
  });
});
