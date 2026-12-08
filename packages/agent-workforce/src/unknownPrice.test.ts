/**
 * A turn whose model has no known price is never free: it is counted at one conservative rate (`pricing.ts`) and flagged,
 * on the turn (`run.event.priceUnknown`) and on the workforce status (`priceUnknown`), so the world can say the spend is an estimate.
 */
import { describe, expect, it } from "vitest";
import type { ModelCompletion, ModelTransport } from "@builderforce/agent-run";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { readWorkforce } from "./org.js";
import { MC_PER_USD, UNKNOWN_PRICE_USD_PER_MTOK, UNKNOWN_TURN_TOKENS, unknownTurnMc } from "./pricing.js";
import { workforceStatus } from "./status.js";
import { createWorkforce } from "./workforce.js";
import type { WorkforceEvent } from "./events.js";

const noEnvironment = (): EnvironmentToolPort => ({ call: async (tool) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) });

function setup(completion: ModelCompletion, budget?: { usdPerDay: number }) {
  const model: ModelTransport = { async complete() { return completion; } };
  const workforce = createWorkforce({
    org: readWorkforce({ name: "Priced", agents: { writer: { role: "writer", tools: [] } }, capabilities: { workforce: { ...(budget ? { budget } : {}) } } }),
    model,
    environment: noEnvironment,
    correlation: { environmentId: "env-1", runtimeId: "rt-1" },
  });
  const events: WorkforceEvent[] = [];
  workforce.events.subscribe((event) => events.push(event));
  return { workforce, events };
}

const modelTurns = (events: readonly WorkforceEvent[]) => events.flatMap((event) => (event.type === "run.event" && event.kind === "model.completed" ? [event] : []));

describe("unknownTurnMc", () => {
  it("prices a turn's own tokens at the declared rate", () => {
    expect(unknownTurnMc({ inputTokens: 600_000, outputTokens: 400_000 })).toBe(UNKNOWN_PRICE_USD_PER_MTOK * MC_PER_USD);
  });

  it("counts a turn that reports no tokens at the declared default size, never zero", () => {
    expect(unknownTurnMc()).toBe(Math.ceil((UNKNOWN_TURN_TOKENS / 1_000_000) * UNKNOWN_PRICE_USD_PER_MTOK * MC_PER_USD));
    expect(unknownTurnMc({ inputTokens: 0, outputTokens: 0 })).toBeGreaterThan(0);
  });
});

describe("a workforce turn with an unknown price", () => {
  it("regression: a turn with an unknown price is not counted as $0", async () => {
    const { workforce, events } = setup({ content: "Done.", usage: { inputTokens: 1_000, outputTokens: 500 } });
    await workforce.start();
    workforce.assign("writer", "Draft a post.");
    await workforce.idle();
    expect(workforce.spentMc()).toBe(unknownTurnMc({ inputTokens: 1_000, outputTokens: 500 }));
    expect(workforce.spentMc()).toBeGreaterThan(0);
    const [turn] = modelTurns(events);
    expect(turn).toMatchObject({ priceUnknown: true, pricedMc: workforce.spentMc() });
  });

  it("flags the workforce status, and spend rises with it", async () => {
    const { workforce } = setup({ content: "Done." });
    await workforce.start();
    expect(workforceStatus(workforce.org, workforce).priceUnknown).toBe(false);
    workforce.assign("writer", "Draft a post.");
    await workforce.idle();
    const status = workforceStatus(workforce.org, workforce);
    expect(status.priceUnknown).toBe(true);
    expect(status.spend.usd).toBeGreaterThan(0);
  });

  it("a priced turn is charged as priced and carries no flag", async () => {
    const { workforce, events } = setup({ content: "Done.", usage: { costMc: 40, pricedMc: 40, inputTokens: 10, outputTokens: 5 } });
    await workforce.start();
    workforce.assign("writer", "Draft a post.");
    await workforce.idle();
    expect(workforce.spentMc()).toBe(40);
    expect(modelTurns(events)[0]).not.toHaveProperty("priceUnknown");
    expect(workforceStatus(workforce.org, workforce).priceUnknown).toBe(false);
  });

  it("regression: an unknown price counts toward the daily budget, so the workforce stops sooner, not never", async () => {
    // $0.001 a day is below one unpriced turn at the fallback rate.
    const { workforce, events } = setup({ content: "Done." }, { usdPerDay: 0.001 });
    await workforce.start();
    workforce.assign("writer", "Draft a post.");
    await workforce.idle();
    expect(events.some((event) => event.type === "budget.threshold.reached")).toBe(true);
    expect(workforce.assign("writer", "Again.")).toMatchObject({ ok: false });
  });
});
